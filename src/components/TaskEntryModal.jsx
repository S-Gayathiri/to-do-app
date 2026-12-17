import React, { useState, useEffect, useRef } from 'react';
import { X, Calendar as CalendarIcon, Clock, Check } from 'lucide-react';
import { useTasks } from '../contexts/TaskContext';
import { format, addDays } from 'date-fns';
import { TIME_BLOCKS, HOURLY_TIMES } from '../utils/timeBlocks';
import { normalizeToYMD, normalizeTimeTo24h, safeFormatYMD } from '../utils/dateUtils';

export default function TaskEntryModal({ isOpen, onClose, defaultBlock = 'morning', editingTask = null }) {
  const { selectedDate, addTask, updateTask } = useTasks();

  const [title, setTitle] = useState('');
  const [timeBlock, setTimeBlock] = useState(defaultBlock);
  const [reminderTime, setReminderTime] = useState('');
  const [taskDate, setTaskDate] = useState(format(selectedDate, 'yyyy-MM-dd'));
  const inputRef = useRef(null);
  const customDateInputRef = useRef(null);
  const customTimeInputRef = useRef(null);

  const today = new Date();
  const upcomingDates = [0, 1, 2, 3, 4].map(daysAhead => {
    const d = addDays(today, daysAhead);
    const dateStr = format(d, 'yyyy-MM-dd');
    let label = format(d, 'EEE');
    if (daysAhead === 0) label = 'Today';
    else if (daysAhead === 1) label = 'Tomorrow';

    return {
      dateStr,
      label,
      subLabel: format(d, 'MMM d')
    };
  });

  const isCustomDate = !upcomingDates.some(ud => ud.dateStr === taskDate);

  useEffect(() => {
    if (isOpen) {
      if (editingTask) {
        setTitle(editingTask.title || '');
        setTimeBlock(editingTask.time_block || defaultBlock);
        setReminderTime(normalizeTimeTo24h(editingTask.reminder_time) || '09:00');
        setTaskDate(normalizeToYMD(editingTask.task_date) || format(selectedDate, 'yyyy-MM-dd'));
      } else {
        setTitle('');
        setTimeBlock(defaultBlock);
        const blockDef = TIME_BLOCKS.find(b => b.id === defaultBlock);
        setReminderTime(blockDef ? blockDef.defaultTime : '09:00');
        setTaskDate(format(selectedDate, 'yyyy-MM-dd'));
      }
      setTimeout(() => inputRef.current?.focus(), 100);
    }
  }, [isOpen, defaultBlock, selectedDate, editingTask]);

  const handleTimeBlockSelect = (blockId) => {
    setTimeBlock(blockId);
    const blockDef = TIME_BLOCKS.find(b => b.id === blockId);
    if (blockDef) {
      setReminderTime(blockDef.defaultTime);
    }
  };

  const handleSubmit = (e) => {
    if (e) e.preventDefault();
    if (!title.trim()) return;

    const payload = {
      title: title.trim(),
      profile: 'PattuThangam',
      task_date: taskDate,
      time_block: timeBlock,
      reminder_time: reminderTime,
      is_recurring: false,
      recurrence_pattern: '',
      completed_dates: ''
    };

    if (editingTask) {
      updateTask(editingTask.id, payload);
    } else {
      addTask(payload);
    }

    onClose();
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  if (!isOpen) return null;

  const currentHourlyTimes = HOURLY_TIMES[timeBlock] || [];
  const isCustomTime = Boolean(reminderTime && !currentHourlyTimes.some(ht => ht.value === reminderTime));

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/40 backdrop-blur-sm p-3 sm:p-0">
      <div className="bg-white w-full max-w-md rounded-3xl shadow-2xl overflow-hidden animate-slide-up sm:animate-fade-in pb-safe">
        <form onSubmit={handleSubmit}>
          <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
            <h2 className="text-base font-bold text-slate-800">
              {editingTask ? 'Edit Task' : 'Quick Add Task'}
            </h2>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-full hover:bg-slate-100 text-slate-400 hover:text-slate-600 transition-colors"
            >
              <X size={18} />
            </button>
          </div>

          <div className="p-5 space-y-4 max-h-[75vh] overflow-y-auto">
            <div>
              <input
                ref={inputRef}
                type="text"
                placeholder="What needs to be done?"
                className="w-full text-base font-medium text-slate-800 placeholder-slate-400 bg-slate-50 border border-slate-200 rounded-2xl px-4 py-3 outline-none focus:border-brand-500 focus:bg-white focus:ring-2 focus:ring-brand-500/20 transition-all"
                value={title}
                onChange={e => setTitle(e.target.value)}
                onKeyDown={handleKeyDown}
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wider ml-1">
                Select Date
              </label>
              <div className="grid grid-cols-3 gap-2">
                {upcomingDates.map(ud => {
                  const isSelected = taskDate === ud.dateStr;
                  return (
                    <button
                      key={ud.dateStr}
                      type="button"
                      onClick={() => setTaskDate(ud.dateStr)}
                      className={`flex flex-col items-center justify-center py-2 px-1 rounded-xl text-xs transition-all ${
                        isSelected
                          ? 'bg-brand-600 text-white font-bold shadow-md shadow-brand-500/30 scale-[1.02]'
                          : 'bg-slate-50 text-slate-600 hover:bg-slate-100 border border-slate-200/60 font-medium'
                      }`}
                    >
                      <span className="font-semibold">{ud.label}</span>
                      <span className={`text-[10px] ${isSelected ? 'text-brand-100' : 'text-slate-400'}`}>
                        {ud.subLabel}
                      </span>
                    </button>
                  );
                })}

                <div className="relative">
                  <button
                    type="button"
                    onClick={() =>
                      customDateInputRef.current?.showPicker
                        ? customDateInputRef.current.showPicker()
                        : customDateInputRef.current?.focus()
                    }
                    className={`w-full h-full flex flex-col items-center justify-center py-2 px-1 rounded-xl text-xs transition-all ${
                      isCustomDate
                        ? 'bg-brand-600 text-white font-bold shadow-md shadow-brand-500/30 scale-[1.02]'
                        : 'bg-slate-50 text-slate-600 hover:bg-slate-100 border border-slate-200/60 font-medium'
                    }`}
                  >
                    <span className="flex items-center gap-1 font-semibold">
                      <CalendarIcon size={12} />
                      {isCustomDate ? safeFormatYMD(taskDate, 'MMM d', 'Custom') : 'Custom'}
                    </span>
                    <span className={`text-[10px] ${isCustomDate ? 'text-brand-100' : 'text-slate-400'}`}>
                      {isCustomDate ? 'Selected' : 'Pick date'}
                    </span>
                  </button>
                  <input
                    ref={customDateInputRef}
                    type="date"
                    value={taskDate}
                    onChange={e => e.target.value && setTaskDate(e.target.value)}
                    onClick={(e) => e.currentTarget.showPicker?.()}
                    className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                  />
                </div>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wider ml-1">
                Time Block
              </label>
              <div className="grid grid-cols-4 gap-1.5">
                {TIME_BLOCKS.map(block => {
                  const isSelected = timeBlock === block.id;
                  return (
                    <button
                      key={block.id}
                      type="button"
                      onClick={() => handleTimeBlockSelect(block.id)}
                      className={`flex flex-col items-center py-2 px-1 rounded-xl text-xs transition-all ${
                        isSelected
                          ? 'bg-slate-800 text-white font-bold shadow-md shadow-slate-900/20 scale-[1.02]'
                          : 'bg-slate-50 text-slate-600 hover:bg-slate-100 border border-slate-200/60 font-medium'
                      }`}
                    >
                      <span className="text-sm">{block.icon}</span>
                      <span className="text-[11px] mt-0.5">{block.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wider ml-1 flex items-center justify-between">
                <span>Reminder Time</span>
                <span className="text-brand-600 font-semibold normal-case">
                  🔔 {reminderTime}
                </span>
              </label>
              <div className="grid grid-cols-4 gap-1.5">
                {currentHourlyTimes.map(ht => {
                  const isSelected = reminderTime === ht.value;
                  return (
                    <button
                      key={ht.value}
                      type="button"
                      onClick={() => setReminderTime(ht.value)}
                      className={`py-2 px-1.5 rounded-xl text-xs font-semibold transition-all text-center ${
                        isSelected
                          ? 'bg-brand-500 text-white shadow-sm'
                          : 'bg-slate-50 text-slate-600 hover:bg-slate-100 border border-slate-200/60'
                      }`}
                    >
                      {ht.label}
                    </button>
                  );
                })}

                <div className="relative">
                  <button
                    type="button"
                    onClick={() => {
                      if (customTimeInputRef.current?.showPicker) {
                        customTimeInputRef.current.showPicker();
                      } else {
                        customTimeInputRef.current?.focus();
                      }
                    }}
                    className={`w-full py-2 px-1.5 rounded-xl text-xs font-semibold transition-all flex items-center justify-center gap-1 ${
                      isCustomTime
                        ? 'bg-brand-500 text-white shadow-sm'
                        : 'bg-slate-50 text-slate-600 hover:bg-slate-100 border border-slate-200/60'
                    }`}
                  >
                    <Clock size={12} />
                    <span>{isCustomTime ? reminderTime : 'Custom'}</span>
                  </button>
                  <input
                    ref={customTimeInputRef}
                    type="time"
                    value={reminderTime || '09:00'}
                    onChange={(e) => {
                      if (e.target.value) {
                        setReminderTime(e.target.value);
                      }
                    }}
                    onClick={(e) => e.currentTarget.showPicker?.()}
                    className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="p-4 border-t border-slate-100 bg-slate-50">
            <button
              type="submit"
              disabled={!title.trim()}
              className="w-full bg-brand-600 hover:bg-brand-700 disabled:bg-slate-300 disabled:cursor-not-allowed text-white font-bold py-3.5 rounded-2xl shadow-lg shadow-brand-500/20 transition-all active:scale-[0.98] flex items-center justify-center gap-2"
            >
              <Check size={18} />
              {editingTask ? 'Update Task' : 'Add Task'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
