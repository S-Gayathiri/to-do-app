import {
  parseBody,
  findTaskRow,
  isTruthy,
  updateSheetRow,
  withTasksSheetFallback
} from './utils/googleSheets.js';

function normalizeToYMD(dStr) {
  if (!dStr) return '';
  const s = String(dStr).trim();
  if (s.includes('-')) {
    const parts = s.split('-').map(Number);
    if (parts.length >= 3 && !parts.some(isNaN)) {
      return `${parts[0]}-${String(parts[1]).padStart(2, '0')}-${String(parts[2]).padStart(2, '0')}`;
    }
  }
  if (s.includes('/')) {
    const parts = s.split('/').map(Number);
    if (parts.length >= 3 && !parts.some(isNaN)) {
      const y = parts[2] > 1000 ? parts[2] : 2000 + parts[2];
      if (parts[0] > 12) {
        return `${y}-${String(parts[1]).padStart(2, '0')}-${String(parts[0]).padStart(2, '0')}`;
      }
      return `${y}-${String(parts[0]).padStart(2, '0')}-${String(parts[1]).padStart(2, '0')}`;
    }
  }
  return '';
}

function parseTimeTo24h(t) {
  if (!t) return null;
  const str = String(t).trim().toLowerCase();
  const isPM = str.includes('pm');
  const isAM = str.includes('am');
  const clean = str.replace(/[^\d:]/g, '');
  const parts = clean.split(':').map(Number);
  if (parts.length === 0 || isNaN(parts[0])) return null;
  let hours = parts[0];
  const minutes = parts.length > 1 && !isNaN(parts[1]) ? parts[1] : 0;
  if (isPM && hours < 12) hours += 12;
  if (isAM && hours === 12) hours = 0;
  return { hours, minutes };
}

function formatDateTimeInZone(date, timeZone) {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23'
  });
  const parts = formatter.formatToParts(date);
  const map = {};
  for (const p of parts) map[p.type] = p.value;
  return {
    dateStr: `${map.year}-${map.month}-${map.day}`,
    timeStr: `${map.hour}:${map.minute}`,
    wallMs: Date.UTC(
      Number(map.year),
      Number(map.month) - 1,
      Number(map.day),
      Number(map.hour),
      Number(map.minute),
      Number(map.second)
    )
  };
}

function zonedWallTimeToUTC(dateStr, timeStr, timeZone) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const [hh, mm] = timeStr.split(':').map(Number);
  const targetWallMs = Date.UTC(y, m - 1, d, hh, mm, 0);
  const getOffsetMs = (utcMs) => formatDateTimeInZone(new Date(utcMs), timeZone).wallMs - utcMs;
  const firstPass = targetWallMs - getOffsetMs(targetWallMs);
  return new Date(targetWallMs - getOffsetMs(firstPass));
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const { taskId, minutesToAdd = 60, timeZone = 'Asia/Kolkata' } = parseBody(req);
    if (!taskId) return res.status(400).json({ error: 'Missing taskId' });

    const { rowIndex, sheetRowNumber, row: taskRow } = await findTaskRow(taskId);
    if (rowIndex === -1) {
      return res.status(404).json({ error: 'Task not found' });
    }

    const title = taskRow[2];
    const isRecurring = isTruthy(taskRow[8]);
    const parsedTime = parseTimeTo24h(taskRow[6]);
    const tz = timeZone || 'Asia/Kolkata';

    let newDateStr;
    let newTimeStr;
    let reminderUtcDate;

    if (parsedTime) {
      let baseDateStr = normalizeToYMD(taskRow[3]);
      if (isRecurring || !baseDateStr) {
        baseDateStr = formatDateTimeInZone(new Date(), tz).dateStr;
      }
      const [year, month, day] = baseDateStr.split('-').map(Number);
      const wallUtc = new Date(
        Date.UTC(year, month - 1, day, parsedTime.hours, parsedTime.minutes + Number(minutesToAdd), 0)
      );
      newDateStr = wallUtc.toISOString().slice(0, 10);
      newTimeStr = wallUtc.toISOString().slice(11, 16);
      reminderUtcDate = zonedWallTimeToUTC(newDateStr, newTimeStr, tz);
    }

    // If the task had no valid time or adding minutes still lands in the past, snooze from right now
    if (!reminderUtcDate || reminderUtcDate.getTime() <= Date.now()) {
      reminderUtcDate = new Date(Date.now() + Number(minutesToAdd) * 60 * 1000);
      const formatted = formatDateTimeInZone(reminderUtcDate, tz);
      newDateStr = formatted.dateStr;
      newTimeStr = formatted.timeStr;
    }

    if (!isRecurring) {
      await withTasksSheetFallback(prefix =>
        updateSheetRow(`${prefix}D${sheetRowNumber}`, [[newDateStr]])
      );
      await withTasksSheetFallback(prefix =>
        updateSheetRow(`${prefix}G${sheetRowNumber}`, [[newTimeStr]])
      );
    }

    const host = req.headers.host;
    const isLocal = host && (host.includes('localhost') || host.includes('127.0.0.1'));
    const protocol = isLocal ? 'http' : (req.headers['x-forwarded-proto'] || 'https');
    const scheduleUrl = `${protocol}://${host}/api/schedule-reminder`;

    const schedRes = await fetch(scheduleUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        taskId,
        title,
        reminderTimeISO: reminderUtcDate.toISOString(),
        reminder_time: newTimeStr,
        task_date: newDateStr,
        timeZone: tz,
        is_snooze: isRecurring
      })
    });

    if (!schedRes.ok) {
      const errText = await schedRes.text();
      console.error('Failed to reschedule snoozed reminder:', schedRes.status, errText);
      return res.status(502).json({ error: 'Failed to schedule snoozed reminder' });
    }

    return res.status(200).json({ success: true, message: `Task snoozed by ${minutesToAdd} minutes` });
  } catch (error) {
    console.error('Error postponing task:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
}
