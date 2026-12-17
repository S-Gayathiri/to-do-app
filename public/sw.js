self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('push', (event) => {
  const data = event.data ? event.data.json() : {};
  const title = data.title || 'Reminder';

  const actions = data.taskId
    ? [
        { action: 'mark_done', title: '✅ Mark as done' },
        { action: 'postpone_1h', title: '⏳ Snooze 1 hr' }
      ]
    : [];

  const options = {
    body: data.body || 'You have a scheduled task.',
    icon: '/logo.png',
    badge: '/logo.png',
    vibrate: [200, 100, 200],
    requireInteraction: true,
    data: { taskId: data.taskId },
    tag: data.taskId ? `task-${data.taskId}` : undefined,
    actions
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

async function notifyClients(message) {
  try {
    const clientList = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of clientList) {
      client.postMessage(message);
    }
  } catch (e) {
    console.error('Error notifying clients:', e);
  }
}

self.addEventListener('notificationclick', (event) => {
  event.notification.close();

  const action = event.action || '';
  const data = event.notification.data || {};
  const taskId = data.taskId;
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata';

  if (action === 'mark_done' && taskId) {
    event.waitUntil(
      fetch('/api/mark-task-done', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ taskId, timeZone })
      })
        .then((res) => {
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          return notifyClients({ type: 'TASK_UPDATED', action: 'mark_done', taskId });
        })
        .catch((err) => console.error('Error in mark_done action:', err))
    );
  } else if (action.startsWith('postpone') && taskId) {
    event.waitUntil(
      fetch('/api/postpone-task', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ taskId, minutesToAdd: 60, timeZone })
      })
        .then((res) => {
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          return notifyClients({ type: 'TASK_UPDATED', action: 'postpone', taskId });
        })
        .catch((err) => console.error('Error in postpone action:', err))
    );
  } else {
    event.waitUntil(
      self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
        if (clientList.length > 0) {
          const focusedClient = clientList.find((c) => c.focused) || clientList[0];
          return focusedClient.focus();
        }
        return self.clients.openWindow('/');
      })
    );
  }
});
