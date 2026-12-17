import { parseYMDToDate, normalizeTimeTo24h } from '../utils/dateUtils';

function urlB64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

function getNormalizedTimeZone() {
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata';
  return tz === 'Asia/Calcutta' ? 'Asia/Kolkata' : tz;
}

async function registerSubscriptionWithBackend(subscription) {
  const res = await fetch('/api/subscribe', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ subscription }),
  });
  if (!res.ok) {
    throw new Error(`Subscribe failed (${res.status})`);
  }
}

export const initNotifications = async () => {
  if (!('serviceWorker' in navigator)) return;
  try {
    await navigator.serviceWorker.register('/sw.js');

    // Keep push subscription healthy across PWA restarts / browser endpoint rotations
    if (
      typeof Notification !== 'undefined' &&
      Notification.permission === 'granted' &&
      localStorage.getItem('notifications_enabled') === 'true' &&
      !sessionStorage.getItem('push_synced_this_session')
    ) {
      const registration = await navigator.serviceWorker.ready;
      const existingSub = await registration.pushManager.getSubscription();
      if (existingSub) {
        await registerSubscriptionWithBackend(existingSub);
      } else {
        await subscribeToPush();
      }
      sessionStorage.setItem('push_synced_this_session', '1');
    }
  } catch (error) {
    console.error('SW / push init failed:', error);
  }
};

export const requestNotificationPermission = async () => {
  if (!('Notification' in window)) return false;

  let permission = Notification.permission;
  if (permission !== 'granted') {
    permission = await Notification.requestPermission();
  }

  if (permission === 'granted') {
    await subscribeToPush();
  }

  return permission === 'granted';
};

const subscribeToPush = async () => {
  try {
    const registration = await navigator.serviceWorker.ready;
    const publicKey = import.meta.env.VITE_VAPID_PUBLIC_KEY;

    if (!publicKey) {
      console.warn('VAPID public key not found in env');
      return;
    }

    const applicationServerKey = urlB64ToUint8Array(publicKey);
    const subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey,
    });

    await registerSubscriptionWithBackend(subscription);
  } catch (err) {
    console.error('Failed to subscribe to push notifications:', err);
  }
};

export const scheduleTaskReminder = async (task) => {
  if (!task) return { ok: true };

  if (!task.reminder_time) {
    if (task.id) {
      try {
        const res = await fetch('/api/schedule-reminder', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            taskId: task.id,
            title: task.title || '',
            reminder_time: '',
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) return { ok: false, error: data.error || `HTTP ${res.status}` };
        return { ok: true, data };
      } catch (err) {
        return { ok: false, error: err.message };
      }
    }
    return { ok: true };
  }

  const normalizedTime = normalizeTimeTo24h(task.reminder_time);
  const isRecurring = Boolean(task.is_recurring && task.recurrence_pattern);
  const timeZone = getNormalizedTimeZone();
  let reminderTimeISO = null;

  const baseDate = parseYMDToDate(task.task_date);
  if (baseDate && normalizedTime) {
    const [hours, minutes] = normalizedTime.split(':').map(Number);

    if (!isNaN(hours) && !isNaN(minutes)) {
      const date = new Date(
        baseDate.getFullYear(),
        baseDate.getMonth(),
        baseDate.getDate(),
        hours,
        minutes,
        0
      );
      if (!isNaN(date.getTime())) {
        if (!isRecurring && date.getTime() < Date.now()) {
          return { ok: true, skipped: true };
        }
        reminderTimeISO = date.toISOString();
      }
    }
  }

  try {
    const response = await fetch('/api/schedule-reminder', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        taskId: task.id,
        title: task.title,
        reminderTimeISO,
        reminder_time: normalizedTime || task.reminder_time,
        task_date: task.task_date,
        timeZone,
        is_recurring: isRecurring,
        recurrence_pattern: task.recurrence_pattern || ''
      }),
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const errMsg = data.error || data.details || `HTTP ${response.status}`;
      console.error('Failed to schedule reminder on backend:', response.status, errMsg);
      return { ok: false, error: errMsg };
    }
    return { ok: true, data };
  } catch (err) {
    console.error('Network error scheduling reminder:', err);
    return { ok: false, error: err.message };
  }
};

export const cleanupOrphanedSchedules = async () => {
  const res = await fetch('/api/schedule-reminder', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'cleanup' })
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
};

export const getActiveSchedules = async () => {
  const res = await fetch('/api/schedule-reminder');
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
};
