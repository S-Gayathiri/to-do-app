import { format } from 'date-fns';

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
  return '';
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

export function timeToMinutes(t) {
  const normalized = normalizeTimeTo24h(t);
  if (!normalized || !normalized.includes(':')) return Number.MAX_SAFE_INTEGER;
  const [h, m] = normalized.split(':').map(Number);
  if (isNaN(h) || isNaN(m)) return Number.MAX_SAFE_INTEGER;
  return h * 60 + m;
}

export function parseYMDToDate(dStr) {
  const normalized = normalizeToYMD(dStr);
  if (!normalized) return null;
  const [y, m, d] = normalized.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  return isNaN(date.getTime()) ? null : date;
}

export function safeFormatYMD(dStr, pattern, fallback = '') {
  const date = parseYMDToDate(dStr);
  if (!date) return fallback || dStr || '';
  return format(date, pattern);
}
