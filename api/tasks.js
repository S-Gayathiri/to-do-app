import {
  parseBody,
  readTasksSheet,
  rowsToTasks,
  taskToRow,
  findTaskRow,
  appendToSheet,
  updateSheetRow,
  withTasksSheetFallback
} from './utils/googleSheets.js';

export default async function handler(req, res) {
  try {
    if (req.method === 'GET') {
      const rows = await readTasksSheet();
      const tasks = rowsToTasks(rows);
      return res.status(200).json({ tasks });
    }

    const body = parseBody(req);

    if (req.method === 'POST') {
      const task = body.task || body;
      if (!task?.id || !task?.title) {
        return res.status(400).json({ error: 'Missing required task fields (id, title)' });
      }

      const row = taskToRow({ ...task, profile: 'PattuThangam' });
      await withTasksSheetFallback(prefix => appendToSheet(`${prefix}A:K`, [row]));
      return res.status(200).json({ success: true });
    }

    if (req.method === 'PUT') {
      if (body.action === 'carry_forward') {
        const { taskIds, targetDate } = body;
        if (!Array.isArray(taskIds) || !targetDate) {
          return res.status(400).json({ error: 'Missing taskIds or targetDate' });
        }

        const rows = await readTasksSheet();
        const allTasks = rowsToTasks(rows);
        const idSet = new Set(taskIds.map(id => String(id).trim()));

        for (let i = 1; i < rows.length; i++) {
          const rowId = rows[i]?.[0] ? String(rows[i][0]).trim() : '';
          if (!rowId || !idSet.has(rowId)) continue;

          const existing = allTasks.find(t => String(t.id).trim() === rowId);
          if (!existing || existing.is_recurring) continue;

          const updated = { ...existing, task_date: targetDate };
          const sheetRow = i + 1;
          await withTasksSheetFallback(prefix =>
            updateSheetRow(`${prefix}A${sheetRow}:K${sheetRow}`, [taskToRow(updated)])
          );
        }

        return res.status(200).json({ success: true });
      }

      const task = body.task || body;
      if (!task?.id) {
        return res.status(400).json({ error: 'Missing task id' });
      }

      const { rowIndex, sheetRowNumber } = await findTaskRow(task.id);
      if (rowIndex === -1) {
        return res.status(404).json({ error: 'Task not found' });
      }

      const row = taskToRow({ ...task, profile: task.profile || 'PattuThangam' });
      await withTasksSheetFallback(prefix =>
        updateSheetRow(`${prefix}A${sheetRowNumber}:K${sheetRowNumber}`, [row])
      );
      return res.status(200).json({ success: true });
    }

    return res.status(405).json({ error: 'Method not allowed' });
  } catch (error) {
    console.error('Tasks API error:', error);
    return res.status(500).json({ error: error.message || 'Internal server error' });
  }
}
