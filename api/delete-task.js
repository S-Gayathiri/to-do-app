import { Client } from '@upstash/qstash';
import { parseBody, findTaskRow, deleteSheetRow } from './utils/googleSheets.js';

const qstashClient = new Client({
  token: process.env.VITE_QSTASH_TOKEN || process.env.QSTASH_TOKEN,
  baseUrl: process.env.VITE_QSTASH_URL || process.env.QSTASH_URL || 'https://qstash.upstash.io'
});

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const { taskId } = parseBody(req);
    if (!taskId) return res.status(400).json({ error: 'Missing taskId' });

    try {
      await qstashClient.schedules.delete(`task-${taskId}`);
    } catch {
      // Ignore if no recurring schedule existed
    }

    const { rowIndex } = await findTaskRow(taskId);
    if (rowIndex === -1) {
      return res.status(404).json({ error: 'Task not found' });
    }

    await deleteSheetRow('Tasks', rowIndex);
    return res.status(200).json({ success: true, message: 'Task deleted successfully' });
  } catch (error) {
    console.error('Error deleting task:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
}
