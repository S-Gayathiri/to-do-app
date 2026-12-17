import { appendToSheet, readFromSheet, updateSheetRow, parseBody } from './utils/googleSheets.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const { subscription } = parseBody(req);

    if (!subscription || !subscription.endpoint) {
      return res.status(400).json({ error: 'Invalid subscription object' });
    }

    const sheetData = await readFromSheet('Subscriptions!A:C');
    const rows = sheetData.values || [];

    let rowIndexToUpdate = -1;
    for (let i = 0; i < rows.length; i++) {
      if (!rows[i][1]) continue;
      try {
        const sub = JSON.parse(rows[i][1]);
        if (sub.endpoint === subscription.endpoint) {
          rowIndexToUpdate = i;
          break;
        }
      } catch {
        // Ignore header/non-JSON rows
      }
    }

    const timestamp = new Date().toISOString();
    const subJson = JSON.stringify(subscription);
    const subIdentity = 'PattuThangam';

    if (rowIndexToUpdate !== -1) {
      const sheetRowNumber = rowIndexToUpdate + 1;
      await updateSheetRow(`Subscriptions!A${sheetRowNumber}:C${sheetRowNumber}`, [
        [timestamp, subJson, subIdentity]
      ]);
    } else {
      await appendToSheet('Subscriptions!A:C', [
        [timestamp, subJson, subIdentity]
      ]);
    }

    return res.status(200).json({ success: true });
  } catch (error) {
    console.error('Subscription error:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
}
