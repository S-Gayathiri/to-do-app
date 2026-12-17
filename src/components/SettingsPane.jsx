import React, { useState, useEffect } from 'react';
import { X, Bell, RefreshCw } from 'lucide-react';
import { useTasks } from '../contexts/TaskContext';
import {
  requestNotificationPermission,
  scheduleTaskReminder,
  cleanupOrphanedSchedules,
  getActiveSchedules
} from '../services/notifications';

export default function SettingsPane({ isOpen, onClose }) {
  const { tasks } = useTasks();
  const [notificationsEnabled, setNotificationsEnabled] = useState(
    () =>
      localStorage.getItem('notifications_enabled') === 'true' &&
      typeof Notification !== 'undefined' &&
      Notification.permission === 'granted'
  );
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncStatus, setSyncStatus] = useState('');
  const [isTestingPush, setIsTestingPush] = useState(false);
  const [testPushStatus, setTestPushStatus] = useState('');

  useEffect(() => {
    if (isOpen && typeof Notification !== 'undefined') {
      const granted = Notification.permission === 'granted';
      const stored = localStorage.getItem('notifications_enabled') === 'true';
      setNotificationsEnabled(granted && stored);
    }
  }, [isOpen]);

  const handleTestNotification = async () => {
    setIsTestingPush(true);
    setTestPushStatus('Sending test notification...');
    try {
      const res = await fetch('/api/test-push');
      const data = await res.json();
      if (res.ok && data.success) {
        setTestPushStatus(data.message || '✅ Test push sent! Check your notification bar.');
      } else {
        setTestPushStatus(`❌ ${data.message || 'Failed to send test push.'}`);
      }
    } catch (err) {
      setTestPushStatus(`❌ Error: ${err.message}`);
    } finally {
      setIsTestingPush(false);
    }
  };

  const handleNotificationsToggle = async (e) => {
    const enabled = e.target.checked;
    setNotificationsEnabled(enabled);
    localStorage.setItem('notifications_enabled', String(enabled));
    if (enabled) {
      const granted = await requestNotificationPermission();
      if (!granted) {
        setNotificationsEnabled(false);
        localStorage.setItem('notifications_enabled', 'false');
        alert('Notification permission denied. Please enable it in your browser settings.');
      }
    }
  };

  const handleResyncReminders = async () => {
    const recurringTasks = (tasks || []).filter(t => t.is_recurring && t.reminder_time);
    setIsSyncing(true);
    setSyncStatus('Cleaning up old schedules and syncing...');

    try {
      let cleanedCount = 0;
      try {
        const cleanup = await cleanupOrphanedSchedules();
        cleanedCount = cleanup.deletedCount || 0;
      } catch (err) {
        console.warn('Schedule cleanup warning:', err.message);
      }

      if (recurringTasks.length === 0) {
        setSyncStatus(
          cleanedCount > 0
            ? `Cleaned up ${cleanedCount} old schedule(s). No active recurring tasks found.`
            : 'No recurring tasks with reminders found.'
        );
        return;
      }

      let successCount = 0;
      const errors = [];
      for (const t of recurringTasks) {
        const result = await scheduleTaskReminder(t);
        if (result.ok) {
          successCount++;
        } else {
          errors.push(`"${t.title}": ${result.error}`);
        }
      }

      let activeInfo = '';
      try {
        const active = await getActiveSchedules();
        activeInfo = ` (${active.count} active on QStash)`;
      } catch {
        // Ignore diagnostic count failure
      }

      if (errors.length === 0) {
        const cleanedNote = cleanedCount > 0 ? ` Cleaned up ${cleanedCount} old.` : '';
        setSyncStatus(`✅ Synced ${successCount} recurring reminder(s)${activeInfo}.${cleanedNote}`);
      } else {
        setSyncStatus(`⚠️ ${successCount} synced, ${errors.length} failed${activeInfo}. ${errors[0]}`);
      }
    } catch (err) {
      console.error('Failed to resync reminders:', err);
      setSyncStatus(`❌ Failed to resync: ${err.message}`);
    } finally {
      setIsSyncing(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/50 backdrop-blur-sm transition-opacity">
      <div className="bg-white w-full max-w-sm h-full shadow-2xl flex flex-col animate-slide-in-right">
        <div className="p-4 border-b border-slate-100 flex items-center justify-between">
          <h2 className="text-xl font-bold text-slate-800">Settings</h2>
          <button onClick={onClose} className="p-2 rounded-full hover:bg-slate-100 text-slate-500">
            <X size={20} />
          </button>
        </div>

        <div className="p-6 flex-1 overflow-y-auto space-y-6">
          <section className="space-y-4">
            <div className="flex items-center gap-2 text-slate-800 font-semibold mb-2">
              <Bell size={18} className="text-brand-500" />
              <h3>Notifications</h3>
            </div>

            <div className="flex items-center justify-between bg-slate-50 p-4 rounded-xl border border-slate-100">
              <label htmlFor="notifications-toggle" className="font-medium text-slate-700">
                Enable Push Notifications
              </label>
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  id="notifications-toggle"
                  className="sr-only peer"
                  checked={notificationsEnabled}
                  onChange={handleNotificationsToggle}
                />
                <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-brand-500"></div>
              </label>
            </div>

            <p className="text-sm text-slate-500">
              Receive timely reminders for your scheduled tasks on this device.
            </p>

            <div className="flex flex-col gap-2 pt-2">
              <button
                type="button"
                onClick={handleTestNotification}
                disabled={isTestingPush}
                className="w-full py-2.5 px-4 rounded-xl border border-brand-200 bg-brand-50 hover:bg-brand-100 text-brand-700 text-xs font-semibold flex items-center justify-center gap-2 transition-all active:scale-[0.98] disabled:opacity-50"
              >
                <Bell size={14} className={isTestingPush ? 'animate-bounce' : ''} />
                {isTestingPush ? 'Sending Test Push...' : 'Send Test Notification Now'}
              </button>
              {testPushStatus && (
                <p className="text-[11px] font-medium text-center text-slate-600 bg-slate-50 p-2 rounded-lg border border-slate-100">
                  {testPushStatus}
                </p>
              )}

              <button
                type="button"
                onClick={handleResyncReminders}
                disabled={isSyncing}
                className="w-full py-2.5 px-4 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-semibold flex items-center justify-center gap-2 transition-all active:scale-[0.98] disabled:opacity-50"
              >
                <RefreshCw size={14} className={isSyncing ? 'animate-spin text-brand-600' : 'text-slate-500'} />
                {isSyncing ? 'Resyncing Reminders...' : 'Resync Recurring Reminders'}
              </button>
              {syncStatus && (
                <p className="text-xs text-slate-700 font-medium text-center bg-slate-50 p-2 rounded-lg border border-slate-100 break-words">
                  {syncStatus}
                </p>
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
