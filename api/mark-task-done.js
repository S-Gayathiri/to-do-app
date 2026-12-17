import {
  parseBody,
  findTaskRow,
  isTruthy,
  updateSheetRow,
  withTasksSheetFallback
} from './utils/googleSheets.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const { taskId, timeZone } = parseBody(req);
    if (!taskId) return res.status(400).json({ error: 'Missing taskId' });

    const { rowIndex, sheetRowNumber, row: targetRow } = await findTaskRow(taskId);
    if (rowIndex === -1) {
      return res.status(404).json({ error: 'Task not found' });
    }

    const isRecurring = isTruthy(targetRow[8]);

    if (isRecurring) {
      const tz = timeZone || 'Asia/Kolkata';
      const todayLocal = new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(new Date());
      const existingCompleted = targetRow[10]
        ? String(targetRow[10]).split(',').map(s => s.trim()).filter(Boolean)
        : [];

      if (!existingCompleted.includes(todayLocal)) {
        existingCompleted.push(todayLocal);
      }

      await withTasksSheetFallback(prefix =>
        updateSheetRow(`${prefix}K${sheetRowNumber}`, [[existingCompleted.join(',')]])
      );
    } else {
      await withTasksSheetFallback(prefix =>
        updateSheetRow(`${prefix}F${sheetRowNumber}`, [[true]])
      );
    }

    return res.status(200).json({ success: true, message: 'Task marked as done' });
  } catch (error) {
    console.error('Error marking task done:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
}
