import { Client } from '@upstash/qstash';
import { parseBody, isTruthy, readTasksSheet, rowsToTasks } from './utils/googleSheets.js';

const qstashClient = new Client({
  token: process.env.VITE_QSTASH_TOKEN || process.env.QSTASH_TOKEN,
  baseUrl: process.env.VITE_QSTASH_URL || process.env.QSTASH_URL || 'https://qstash.upstash.io'
});

const daysMap = { sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6 };

function normalizeTimeZone(tz) {
  if (!tz) return 'Asia/Kolkata';
  if (tz === 'Asia/Calcutta') return 'Asia/Kolkata';
  return tz;
}

function getTargetUrl(req) {
  const prodUrl =
    process.env.VERCEL_ENV === 'production' ? process.env.VERCEL_PROJECT_PRODUCTION_URL : null;
  const host = prodUrl || req.headers.host;
  const isLocal = host && (host.includes('localhost') || host.includes('127.0.0.1'));
  const protocol = isLocal ? 'http' : prodUrl ? 'https' : req.headers['x-forwarded-proto'] || 'https';
  return `${protocol}://${host}/api/send-push`;
}

function parseDateParts(taskDate) {
  if (!taskDate) return null;
  const s = String(taskDate).trim();
  if (s.includes('-')) {
    const parts = s.split('-').map(Number);
    if (parts.length >= 3 && !parts.some(isNaN)) {
      return { year: parts[0], month: parts[1], day: parts[2] };
    }
  }
  if (s.includes('/')) {
    const parts = s.split('/').map(Number);
    if (parts.length >= 3 && !parts.some(isNaN)) {
      const year = parts[2] > 1000 ? parts[2] : 2000 + parts[2];
      if (parts[0] > 12) {
        return { year, month: parts[1], day: parts[0] };
      }
      return { year, month: parts[0], day: parts[1] };
    }
  }
  return null;
}

function parseTimeParts(timeStr) {
  const str = String(timeStr || '09:00').trim().toLowerCase();
  const isPM = str.includes('pm');
  const isAM = str.includes('am');
  const clean = str.replace(/[^\d:]/g, '');
  const parts = clean.split(':').map(Number);
  let hours = !isNaN(parts[0]) ? parts[0] : 9;
  const minutes = parts.length > 1 && !isNaN(parts[1]) ? parts[1] : 0;
  if (isPM && hours < 12) hours += 12;
  if (isAM && hours === 12) hours = 0;
  return { hours, minutes };
}

function getCronFromPattern(pattern, timeStr, timeZone = 'Asia/Kolkata', taskDate = null) {
  const { hours, minutes } = parseTimeParts(timeStr);
  const tz = normalizeTimeZone(timeZone);
  const cleanPattern = (pattern || 'daily').trim().toLowerCase();
  const dateParts = parseDateParts(taskDate);

  if (cleanPattern === 'daily') {
    return `CRON_TZ=${tz} ${minutes} ${hours} * * *`;
  }

  if (cleanPattern === 'yearly' || cleanPattern === 'annual') {
    const month = dateParts ? dateParts.month : 1;
    const day = dateParts ? dateParts.day : 1;
    return `CRON_TZ=${tz} ${minutes} ${hours} ${day} ${month} *`;
  }

  if (cleanPattern === 'monthly') {
    const day = dateParts ? dateParts.day : 1;
    return `CRON_TZ=${tz} ${minutes} ${hours} ${day} * *`;
  }

  if (cleanPattern === 'weekly') {
    let dayOfWeek = 0;
    if (dateParts) {
      dayOfWeek = new Date(dateParts.year, dateParts.month - 1, dateParts.day).getDay();
    }
    return `CRON_TZ=${tz} ${minutes} ${hours} * * ${dayOfWeek}`;
  }

  const rawDays = cleanPattern.split(',').map(s => s.trim()).filter(Boolean);
  const dayIndices = rawDays
    .map(day => daysMap[day])
    .filter(idx => idx !== undefined);

  if (dayIndices.length === 0 || dayIndices.length === 7) {
    return `CRON_TZ=${tz} ${minutes} ${hours} * * *`;
  }

  const sortedDays = [...new Set(dayIndices)].sort((a, b) => a - b).join(',');
  return `CRON_TZ=${tz} ${minutes} ${hours} * * ${sortedDays}`;
}

export default async function handler(req, res) {
  if (req.method === 'GET') {
    try {
      const schedules = await qstashClient.schedules.list();
      return res.status(200).json({
        count: schedules.length,
        schedules: schedules.map(s => ({
          scheduleId: s.scheduleId,
          cron: s.cron,
          destination: s.destination,
          isPaused: Boolean(s.isPaused)
        }))
      });
    } catch (error) {
      console.error('Failed to list QStash schedules:', error);
      return res.status(500).json({ error: error.message || 'Failed to list QStash schedules' });
    }
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const body = parseBody(req);

    if (body.action === 'cleanup') {
      const rows = await readTasksSheet();
      const tasks = rowsToTasks(rows);
      const validScheduleIds = new Set(
        tasks
          .filter(t => t.is_recurring && t.reminder_time)
          .map(t => `task-${String(t.id).trim()}`)
      );

      const schedules = await qstashClient.schedules.list();
      let deletedCount = 0;

      for (const s of schedules) {
        if (s.scheduleId?.startsWith('task-') && !validScheduleIds.has(s.scheduleId)) {
          try {
            await qstashClient.schedules.delete(s.scheduleId);
            deletedCount++;
          } catch (err) {
            console.warn(`Failed to delete orphaned schedule ${s.scheduleId}:`, err.message);
          }
        }
      }

      return res.status(200).json({
        success: true,
        deletedCount,
        remainingCount: schedules.length - deletedCount
      });
    }

    const {
      taskId,
      title,
      reminderTimeISO,
      reminder_time,
      task_date,
      timeZone,
      is_recurring,
      recurrence_pattern,
      is_snooze
    } = body;

    const tz = normalizeTimeZone(timeZone);
    const isRecurring = isTruthy(is_recurring);
    const isSnooze = isTruthy(is_snooze);

    if (!title && !taskId) {
      return res.status(400).json({ error: 'Missing title or taskId' });
    }

    const targetUrl = getTargetUrl(req);

    // Clear recurring schedule only when reminder was removed or task is non-recurring
    if (taskId && !isSnooze && (!reminder_time || !isRecurring)) {
      try {
        await qstashClient.schedules.delete(`task-${taskId}`);
      } catch {
        // Ignore if no recurring schedule existed
      }
    }

    if (!reminder_time) {
      return res.status(200).json({ success: true, message: 'No reminder time set, schedule cleared' });
    }

    // 1. Recurring task: upsert recurring QStash schedule
    if (isRecurring && recurrence_pattern && !isSnooze) {
      const cron = getCronFromPattern(recurrence_pattern, reminder_time, tz, task_date);
      const scheduleResponse = await qstashClient.schedules.create({
        scheduleId: `task-${taskId}`,
        destination: targetUrl,
        cron,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          taskId,
          title,
          reminder_time,
          task_date,
          timeZone: tz,
          is_recurring: true,
          recurrence_pattern
        })
      });

      return res.status(200).json({ success: true, scheduleId: scheduleResponse.scheduleId, cron, targetUrl });
    }

    // 2. Non-recurring task (or one-off snooze): schedule one-off message
    if (!reminderTimeISO) {
      return res.status(400).json({ error: 'Missing reminderTimeISO' });
    }

    const reminderTime = new Date(reminderTimeISO);
    if (isNaN(reminderTime.getTime()) || reminderTime.getTime() < Date.now()) {
      return res.status(400).json({ error: 'Reminder time must be in the future' });
    }

    const targetDateStr = task_date || reminderTimeISO.split('T')[0];

    const response = await qstashClient.publishJSON({
      url: targetUrl,
      body: {
        taskId,
        title,
        reminder_time,
        task_date: targetDateStr,
        reminderTimeISO,
        timeZone: tz,
        is_recurring: false,
        is_snooze: isSnooze
      },
      notBefore: Math.floor(reminderTime.getTime() / 1000)
    });

    return res.status(200).json({ success: true, messageId: response.messageId, targetUrl });
  } catch (error) {
    console.error('QStash scheduling error:', error);
    return res.status(500).json({ error: error.message || 'Failed to schedule reminder' });
  }
}
