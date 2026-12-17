import * as jose from 'jose';

const SPREADSHEET_ID = process.env.SPREADSHEET_ID || process.env.VITE_SPREADSHEET_ID;
const CLIENT_EMAIL = process.env.GOOGLE_CLIENT_EMAIL || process.env.VITE_GOOGLE_CLIENT_EMAIL;

function getPrivateKey() {
  let rawKey = process.env.GOOGLE_PRIVATE_KEY || process.env.VITE_GOOGLE_PRIVATE_KEY || '';
  if ((rawKey.startsWith('"') && rawKey.endsWith('"')) || (rawKey.startsWith("'") && rawKey.endsWith("'"))) {
    rawKey = rawKey.slice(1, -1);
  }
  return rawKey.replace(/\\n/g, '\n');
}

let cachedToken = null;
let tokenExpiration = 0;

export function parseBody(req) {
  let body = req.body;
  if (typeof body === 'string') {
    try {
      body = JSON.parse(body);
    } catch {
      return {};
    }
  }
  return body && typeof body === 'object' ? body : {};
}

export function isTruthy(val) {
  return val === true || String(val).trim().toLowerCase() === 'true';
}

export function normalizeToYMD(dStr) {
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
  return s;
}

export function normalizeTimeTo24h(t) {
  if (!t) return '';
  const str = String(t).trim().toLowerCase();
  const isPM = str.includes('pm');
  const isAM = str.includes('am');
  const clean = str.replace(/[^\d:]/g, '');
  const parts = clean.split(':').map(Number);
  if (parts.length === 0 || isNaN(parts[0])) return String(t).trim();
  let hours = parts[0];
  const minutes = parts.length > 1 && !isNaN(parts[1]) ? parts[1] : 0;
  if (isPM && hours < 12) hours += 12;
  if (isAM && hours === 12) hours = 0;
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return String(t).trim();
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

export function taskToRow(task) {
  return [
    task.id,
    task.profile || 'PattuThangam',
    task.title,
    normalizeToYMD(task.task_date) || '',
    task.time_block || 'morning',
    Boolean(task.is_completed),
    normalizeTimeTo24h(task.reminder_time) || '',
    task.created_at || new Date().toISOString(),
    Boolean(task.is_recurring),
    task.recurrence_pattern || '',
    task.completed_dates || ''
  ];
}

export function rowsToTasks(rows = []) {
  if (rows.length <= 1) return [];
  const headers = rows[0];
  return rows
    .slice(1)
    .filter(row => Array.isArray(row) && row.some(cell => cell !== undefined && cell !== ''))
    .map(row => {
      const obj = {};
      headers.forEach((h, i) => {
        const val = row[i];
        if (h === 'is_completed' || h === 'is_recurring') {
          obj[h] = isTruthy(val);
        } else if (h === 'task_date') {
          obj[h] = normalizeToYMD(val);
        } else if (h === 'reminder_time') {
          obj[h] = normalizeTimeTo24h(val);
        } else {
          obj[h] = val ?? '';
        }
      });
      return obj;
    })
    .filter(t => t.id);
}

async function getAccessToken() {
  const privateKeyPem = getPrivateKey();
  if (!SPREADSHEET_ID || !CLIENT_EMAIL || !privateKeyPem) {
    throw new Error('Missing Google Service Account credentials in environment variables.');
  }

  if (cachedToken && Date.now() < tokenExpiration) {
    return cachedToken;
  }

  const now = Math.floor(Date.now() / 1000);
  const payload = {
    iss: CLIENT_EMAIL,
    scope: 'https://www.googleapis.com/auth/spreadsheets',
    aud: 'https://oauth2.googleapis.com/token',
    exp: now + 3600,
    iat: now,
  };

  const privateKeyObj = await jose.importPKCS8(privateKeyPem, 'RS256');
  const jwt = await new jose.SignJWT(payload)
    .setProtectedHeader({ alg: 'RS256', typ: 'JWT' })
    .sign(privateKeyObj);

  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: jwt
    })
  });

  if (!response.ok) {
    const err = await response.text();
    throw new Error(`Failed to get access token: ${err}`);
  }

  const data = await response.json();
  cachedToken = data.access_token;
  tokenExpiration = Date.now() + (data.expires_in - 300) * 1000;
  return cachedToken;
}

export async function appendToSheet(range, values) {
  const token = await getAccessToken();
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${SPREADSHEET_ID}/values/${encodeURIComponent(range)}:append?valueInputOption=RAW`;

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${token}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ values })
  });

  if (!response.ok) {
    const err = await response.text();
    throw new Error(`Failed to append to sheet: ${err}`);
  }
  return response.json();
}

export async function readFromSheet(range) {
  const token = await getAccessToken();
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${SPREADSHEET_ID}/values/${encodeURIComponent(range)}`;

  const response = await fetch(url, {
    method: 'GET',
    headers: {
      'Authorization': `Bearer ${token}`
    }
  });

  if (!response.ok) {
    const err = await response.text();
    throw new Error(`Failed to read from sheet: ${err}`);
  }
  return response.json();
}

export async function updateSheetRow(range, values) {
  const token = await getAccessToken();
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${SPREADSHEET_ID}/values/${encodeURIComponent(range)}?valueInputOption=RAW`;

  const response = await fetch(url, {
    method: 'PUT',
    headers: {
      'Authorization': `Bearer ${token}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ values })
  });

  if (!response.ok) {
    const err = await response.text();
    throw new Error(`Failed to update sheet: ${err}`);
  }
  return response.json();
}

export async function deleteSheetRow(sheetName, rowIndexZeroBased) {
  return deleteSheetRows(sheetName, [rowIndexZeroBased]);
}

export async function deleteSheetRows(sheetName, rowIndicesZeroBased = []) {
  if (!rowIndicesZeroBased.length) return;
  const token = await getAccessToken();

  const metaUrl = `https://sheets.googleapis.com/v4/spreadsheets/${SPREADSHEET_ID}`;
  const metaResponse = await fetch(metaUrl, {
    method: 'GET',
    headers: { 'Authorization': `Bearer ${token}` }
  });

  if (!metaResponse.ok) {
    throw new Error('Failed to get spreadsheet metadata');
  }

  const metaData = await metaResponse.json();
  const sheet = metaData.sheets?.find(s => s.properties.title === sheetName) || metaData.sheets?.[0];

  if (!sheet) {
    throw new Error(`Sheet ${sheetName} not found`);
  }

  const sheetId = sheet.properties.sheetId;
  // Delete from bottom to top so earlier row indices don't shift
  const sortedDesc = [...new Set(rowIndicesZeroBased)].sort((a, b) => b - a);
  const requests = sortedDesc.map(idx => ({
    deleteDimension: {
      range: {
        sheetId,
        dimension: 'ROWS',
        startIndex: idx,
        endIndex: idx + 1
      }
    }
  }));

  const batchUrl = `https://sheets.googleapis.com/v4/spreadsheets/${SPREADSHEET_ID}:batchUpdate`;
  const response = await fetch(batchUrl, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${token}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ requests })
  });

  if (!response.ok) {
    const err = await response.text();
    throw new Error(`Failed to delete row: ${err}`);
  }
  return response.json();
}

export async function pruneExpiredSubscriptions(rows = [], expiredEndpoints = []) {
  if (!expiredEndpoints.length) return;
  const expiredSet = new Set(expiredEndpoints);
  const indicesToDelete = [];

  rows.forEach((row, index) => {
    if (!row[1]) return;
    try {
      const sub = JSON.parse(row[1]);
      if (sub?.endpoint && expiredSet.has(sub.endpoint)) {
        indicesToDelete.push(index);
      }
    } catch {
      // Ignore header/non-JSON rows
    }
  });

  if (indicesToDelete.length > 0) {
    await deleteSheetRows('Subscriptions', indicesToDelete);
  }
}

export async function withTasksSheetFallback(fn) {
  try {
    return await fn('Tasks!');
  } catch {
    return await fn('');
  }
}

export async function readTasksSheet() {
  const data = await withTasksSheetFallback(prefix => readFromSheet(`${prefix}A:K`));
  return data.values || [];
}

export async function findTaskRow(taskId) {
  const rows = await readTasksSheet();
  const targetId = String(taskId).trim();
  for (let i = 1; i < rows.length; i++) {
    if (rows[i]?.[0] && String(rows[i][0]).trim() === targetId) {
      return { rowIndex: i, sheetRowNumber: i + 1, row: rows[i], rows };
    }
  }
  return { rowIndex: -1, sheetRowNumber: -1, row: null, rows };
}
