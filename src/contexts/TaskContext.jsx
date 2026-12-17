import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { format, addDays } from 'date-fns';
import {
  fetchAllTasks,
  createTaskRecord,
  updateTaskRecord,
  carryForwardTaskRecords,
  deleteTaskRecord
} from '../services/tasksApi';
import { scheduleTaskReminder } from '../services/notifications';
import { normalizeToYMD, parseYMDToDate } from '../utils/dateUtils';

const TaskContext = createContext();

export const useTasks = () => useContext(TaskContext);

export const TaskProvider = ({ children }) => {
  const [tasks, setTasks] = useState([]);
  const [loading, setLoading] = useState(false);
  const [tasksLoaded, setTasksLoaded] = useState(false);
  const [selectedDate, setSelectedDate] = useState(new Date());
  const lastFetchRef = useRef(0);
  const lastTodayRef = useRef(format(new Date(), 'yyyy-MM-dd'));

  const loadTasks = useCallback(async ({ silent = false } = {}) => {
    lastFetchRef.current = Date.now();
    if (!silent) setLoading(true);
    try {
      const data = await fetchAllTasks();
      setTasks(data);
    } catch (error) {
      console.error('Failed to fetch tasks from Google Sheets:', error);
      if (!silent) {
        alert('Failed to read tasks from Google Sheets: ' + error.message);
      }
    } finally {
      setTasksLoaded(true);
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadTasks();

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        const currentToday = format(new Date(), 'yyyy-MM-dd');
        if (currentToday !== lastTodayRef.current) {
          lastTodayRef.current = currentToday;
          setSelectedDate(new Date());
        }
        if (Date.now() - lastFetchRef.current > 1500) {
          loadTasks({ silent: true });
        }
      }
    };

    window.addEventListener('focus', handleVisibilityOrFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);

    let handleSwMessage = null;
    if ('serviceWorker' in navigator) {
      handleSwMessage = (event) => {
        if (event.data?.type === 'TASK_UPDATED') {
          const { action, taskId } = event.data;
          if (action === 'mark_done' && taskId) {
            const todayStr = format(new Date(), 'yyyy-MM-dd');
            setTasks(prev =>
              prev.map(t => {
                if (t.id !== taskId) return t;
                if (t.is_recurring) {
                  const list = String(t.completed_dates || '')
                    .split(',')
                    .map(s => s.trim())
                    .filter(Boolean);
                  if (!list.includes(todayStr)) list.push(todayStr);
                  return { ...t, completed_dates: list.join(',') };
                }
                return { ...t, is_completed: true };
              })
            );
          }
          loadTasks({ silent: true });
        }
      };
      navigator.serviceWorker.addEventListener('message', handleSwMessage);
    }

    return () => {
      window.removeEventListener('focus', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      if (handleSwMessage && 'serviceWorker' in navigator) {
        navigator.serviceWorker.removeEventListener('message', handleSwMessage);
      }
    };
  }, [loadTasks]);

  const addTask = async (taskData) => {
    setLoading(true);
    try {
      const newTask = {
        id: crypto.randomUUID(),
        profile: 'PattuThangam',
        ...taskData,
        is_completed: false,
        created_at: new Date().toISOString(),
        completed_dates: taskData.completed_dates || ''
      };

      setTasks(prev => [...prev, newTask]);
      await createTaskRecord(newTask);
      const schedRes = await scheduleTaskReminder(newTask);
      if (schedRes && !schedRes.ok) {
        alert(`Task saved, but reminder could not be scheduled: ${schedRes.error}`);
      }
    } catch (error) {
      console.error('Failed to add task:', error);
      alert('Failed to add task to Google Sheets: ' + error.message);
      loadTasks({ silent: true });
    } finally {
      setLoading(false);
    }
  };

  const updateTask = async (id, updates) => {
    const existingTask = tasks.find(t => t.id === id);
    if (!existingTask) return;

    const updatedTask = { ...existingTask, ...updates };
    setLoading(true);
    setTasks(prev => prev.map(t => (t.id === id ? updatedTask : t)));

    try {
      await updateTaskRecord(updatedTask);
      const schedRes = await scheduleTaskReminder(updatedTask);
      if (schedRes && !schedRes.ok) {
        alert(`Task updated, but reminder could not be scheduled: ${schedRes.error}`);
      }
    } catch (error) {
      console.error('Failed to update task:', error);
      alert('Failed to update task in Google Sheets: ' + error.message);
      loadTasks({ silent: true });
    } finally {
      setLoading(false);
    }
  };

  const isTaskDueOnDate = (task, targetDate) => {
    if (!task) return false;
    const dateStr = typeof targetDate === 'string' ? targetDate : format(targetDate, 'yyyy-MM-dd');
    const taskStartStr = normalizeToYMD(task.task_date);
    const isRecurring = Boolean(task.is_recurring);

    if (!isRecurring) {
      return taskStartStr === dateStr;
    }

    const pattern = String(task.recurrence_pattern || '').trim().toLowerCase();
    if (!pattern) {
      return taskStartStr === dateStr;
    }

    const dateObj = typeof targetDate === 'string' ? parseYMDToDate(targetDate) : targetDate;
    if (!dateObj) return false;

    if (pattern === 'yearly' || pattern === 'annual') {
      const startDate = parseYMDToDate(taskStartStr);
      if (!startDate) return false;
      if (dateObj.getFullYear() < startDate.getFullYear()) return false;
      return (
        dateObj.getMonth() === startDate.getMonth() &&
        dateObj.getDate() === startDate.getDate()
      );
    }

    if (taskStartStr && taskStartStr > dateStr) {
      return false;
    }

    if (pattern === 'daily') {
      return true;
    }

    const dayOfWeek = format(dateObj, 'EEE').toLowerCase();

    if (pattern === 'weekly') {
      const startDate = parseYMDToDate(taskStartStr);
      return startDate ? format(startDate, 'EEE').toLowerCase() === dayOfWeek : false;
    }

    if (pattern === 'monthly') {
      const startDate = parseYMDToDate(taskStartStr);
      return startDate ? dateObj.getDate() === startDate.getDate() : dateObj.getDate() === 1;
    }

    const days = pattern.split(',').map(s => s.trim().toLowerCase());
    return days.includes(dayOfWeek);
  };

  const isTaskCompletedOnDate = (task, targetDate) => {
    const dateStr = typeof targetDate === 'string' ? targetDate : format(targetDate, 'yyyy-MM-dd');
    if (!task.is_recurring) {
      return Boolean(task.is_completed);
    }
    const completedList = String(task.completed_dates || '')
      .split(',')
      .map(s => s.trim())
      .filter(Boolean);
    return completedList.includes(dateStr);
  };

  const getTasksForDate = useCallback(
    (targetDate = selectedDate) => {
      const dateStr = typeof targetDate === 'string' ? targetDate : format(targetDate, 'yyyy-MM-dd');
      return tasks
        .filter(t => isTaskDueOnDate(t, targetDate))
        .map(t => ({
          ...t,
          is_completed: isTaskCompletedOnDate(t, targetDate),
          display_date: dateStr
        }));
    },
    [tasks, selectedDate]
  );

  const toggleTaskCompletion = async (id, targetDate = selectedDate) => {
    const dateStr = typeof targetDate === 'string' ? targetDate : format(targetDate, 'yyyy-MM-dd');
    const task = tasks.find(t => t.id === id);
    if (!task) return;

    if (task.is_recurring) {
      const completedList = String(task.completed_dates || '')
        .split(',')
        .map(s => s.trim())
        .filter(Boolean);
      const isDone = isTaskCompletedOnDate(task, dateStr);
      const updatedCompletedList = isDone
        ? completedList.filter(d => d !== dateStr)
        : [...completedList.filter(d => d !== dateStr), dateStr];
      await updateTask(id, { completed_dates: updatedCompletedList.join(',') });
    } else {
      await updateTask(id, { is_completed: !task.is_completed });
    }
  };

  const deleteTask = async (id) => {
    setTasks(prev => prev.filter(t => t.id !== id));
    try {
      await deleteTaskRecord(id);
    } catch (error) {
      if (error.message?.includes('Task not found')) return;
      console.error('Failed to delete task:', error);
      alert('Failed to delete task in Google Sheets: ' + error.message);
      loadTasks({ silent: true });
    }
  };

  const carryForwardTasks = async (taskIdsToCarryForward) => {
    const tomorrow = format(addDays(new Date(), 1), 'yyyy-MM-dd');
    const tasksToUpdate = tasks.filter(
      t => !t.is_recurring && taskIdsToCarryForward.includes(t.id)
    );
    if (tasksToUpdate.length === 0) return;

    setLoading(true);
    setTasks(prev =>
      prev.map(t =>
        !t.is_recurring && taskIdsToCarryForward.includes(t.id)
          ? { ...t, task_date: tomorrow }
          : t
      )
    );

    try {
      await carryForwardTaskRecords(
        tasksToUpdate.map(t => t.id),
        tomorrow
      );

      for (const t of tasksToUpdate) {
        if (t.reminder_time) {
          const schedRes = await scheduleTaskReminder({ ...t, task_date: tomorrow });
          if (schedRes && !schedRes.ok) {
            alert(`Task carried forward, but reminder failed for "${t.title}": ${schedRes.error}`);
          }
        }
      }
    } catch (error) {
      console.error('Failed to carry forward tasks:', error);
      alert('Failed to carry forward tasks: ' + error.message);
      loadTasks({ silent: true });
    } finally {
      setLoading(false);
    }
  };

  return (
    <TaskContext.Provider
      value={{
        tasks,
        loading,
        tasksLoaded,
        selectedDate,
        setSelectedDate,
        addTask,
        updateTask,
        deleteTask,
        fetchTasks: loadTasks,
        carryForwardTasks,
        isTaskDueOnDate,
        isTaskCompletedOnDate,
        getTasksForDate,
        toggleTaskCompletion
      }}
    >
      {children}
    </TaskContext.Provider>
  );
};
