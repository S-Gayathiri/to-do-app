import webpush from 'web-push';
import {
  readFromSheet,
  parseBody,
  isTruthy,
  readTasksSheet,
  pruneExpiredSubscriptions
} from './utils/googleSheets.js';
import { getRandomQuote } from './utils/quotes.js';

const publicVapidKey = process.env.VAPID_PUBLIC_KEY || process.env.VITE_VAPID_PUBLIC_KEY;
const privateVapidKey = process.env.VAPID_PRIVATE_KEY || process.env.VITE_VAPID_PRIVATE_KEY;

if (publicVapidKey && privateVapidKey) {
  webpush.setVapidDetails('mailto:test@example.com', publicVapidKey, privateVapidKey);
}

function parseTimeToMinutes(t) {
  if (!t || typeof t !== 'string') return null;
  const str = t.trim().toLowerCase();
  const isPM = str.includes('pm');
  const isAM = str.includes('am');
  const clean = str.replace(/[^\d:]/g, '');
  const parts = clean.split(':').map(Number);
  if (parts.length === 0 || isNaN(parts[0])) return null;
  let hours = parts[0];
  const minutes = parts.length > 1 && !isNaN(parts[1]) ? parts[1] : 0;
  if (isPM && hours < 12) hours += 12;
  if (isAM && hours === 12) hours = 0;
  return hours * 60 + minutes;
}

function normalizeYMD(str) {
  if (!str) return null;
  const s = String(str).trim();
  if (/^\d{4}-\d{1,2}-\d{1,2}$/.test(s)) {
    const [y, m, d] = s.split('-').map(Number);
    return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  }
  if (/^\d{1,2}\/\d{1,2}\/\d{4}$/.test(s)) {
    const [a, b, y] = s.split('/').map(Number);
    if (a > 12) return `${y}-${String(b).padStart(2, '0')}-${String(a).padStart(2, '0')}`;
    return `${y}-${String(a).padStart(2, '0')}-${String(b).padStart(2, '0')}`;
  }
  return null;
}

function areDatesDifferentDays(d1Str, d2Str) {
  if (!d1Str || !d2Str) return false;
  if (d1Str.trim() === d2Str.trim()) return false;
  const ymd1 = normalizeYMD(d1Str);
  const ymd2 = normalizeYMD(d2Str);
  if (ymd1 && ymd2) return ymd1 !== ymd2;
  const t1 = Date.parse(d1Str);
  const t2 = Date.parse(d2Str);
  if (isNaN(t1) || isNaN(t2)) return false;
  return Math.abs(t1 - t2) >= 20 * 60 * 60 * 1000;
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const {
    taskId,
    title: initialTitle,
    reminder_time,
    task_date,
    timeZone,
    is_snooze
  } = parseBody(req);

  let title = initialTitle;
  let isYearlyTask = false;
  const isSnooze = isTruthy(is_snooze);

  try {
    if (taskId) {
      try {
        const taskRows = await readTasksSheet();
        const taskRow = taskRows
          .slice(1)
          .find(r => r?.[0] && String(r[0]).trim() === String(taskId).trim());

        if (taskRows.length > 1 && !taskRow) {
          return res.status(200).json({ success: true, message: 'Task deleted, notification skipped' });
        }

        if (taskRow) {
          if (taskRow[2]) title = taskRow[2];

          const isRecurring = isTruthy(taskRow[8]);
          const isCompleted = isTruthy(taskRow[5]);
          const currentReminderTime = String(taskRow[6] || '').trim();
          const currentTaskDate = String(taskRow[3] || '').trim();
          const recurrencePattern = String(taskRow[9] || '').trim();

          if (recurrencePattern) {
            const p = recurrencePattern.toLowerCase();
            isYearlyTask = p.includes('yearly') || p.includes('annual');
          }

          const userTz = timeZone === 'Asia/Calcutta' ? 'Asia/Kolkata' : (timeZone || 'Asia/Kolkata');
          const todayStr = new Intl.DateTimeFormat('en-CA', { timeZone: userTz }).format(new Date());

          if (isRecurring) {
            const completedDates = String(taskRow[10] || '').split(',').map(s => s.trim()).filter(Boolean);
            if (completedDates.includes(todayStr)) {
              return res.status(200).json({ success: true, message: 'Task already completed for today, skipped notification' });
            }
          } else if (isCompleted) {
            return res.status(200).json({ success: true, message: 'Task already completed, skipped notification' });
          }

          if (!currentReminderTime) {
            return res.status(200).json({ success: true, message: 'Task reminder cleared, notification skipped' });
          }

          if (!isSnooze && reminder_time && currentReminderTime) {
            const schedMin = parseTimeToMinutes(reminder_time);
            const sheetMin = parseTimeToMinutes(currentReminderTime);
            if (schedMin !== null && sheetMin !== null && schedMin !== sheetMin) {
              return res.status(200).json({ success: true, message: 'Stale reminder time, skipped' });
            }
          }

          if (!isSnooze && !isRecurring && task_date && currentTaskDate) {
            if (areDatesDifferentDays(currentTaskDate, task_date)) {
              return res.status(200).json({ success: true, message: 'Stale task date, skipped' });
            }
          }
        }
      } catch (err) {
        console.error('Error verifying task in send-push (failing open):', err);
      }
    }

    if (!title) {
      return res.status(400).json({ error: 'Missing title' });
    }

    const sheetData = await readFromSheet('Subscriptions!A:C');
    const data = sheetData.values || [];
    if (data.length === 0) {
      return res.status(200).json({ success: true, message: 'No subscriptions found' });
    }

    const uniqueSubs = new Map();
    data.forEach(row => {
      if (!row[1]) return;
      try {
        const sub = JSON.parse(row[1]);
        if (sub?.endpoint) {
          uniqueSubs.set(sub.endpoint, sub);
        }
      } catch {
        // Skip header or invalid JSON row
      }
    });

    const subscriptions = Array.from(uniqueSubs.values());
    if (subscriptions.length === 0) {
      return res.status(200).json({ success: true, message: 'No valid subscriptions found' });
    }

    const payload = JSON.stringify({
      title: title || 'Task Reminder',
      body: isYearlyTask
        ? `🎉 Anniversary / Birthday Reminder! Celebrate ${title} today!`
        : getRandomQuote(),
      url: '/',
      taskId
    });

    const expiredEndpoints = [];
    let sentCount = 0;

    await Promise.all(
      subscriptions.map(sub =>
        webpush
          .sendNotification(sub, payload, { urgency: 'high' })
          .then(() => {
            sentCount++;
          })
          .catch(err => {
            console.error('Error sending push to subscription:', err.statusCode || err.message);
            if (err.statusCode === 410 || err.statusCode === 404) {
              expiredEndpoints.push(sub.endpoint);
            }
          })
      )
    );

    if (expiredEndpoints.length > 0) {
      await pruneExpiredSubscriptions(data, expiredEndpoints).catch(err =>
        console.warn('Failed to prune expired subscriptions:', err.message)
      );
    }

    return res.status(200).json({ success: true, sentCount, prunedCount: expiredEndpoints.length });
  } catch (error) {
    console.error('Send push error:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
}
