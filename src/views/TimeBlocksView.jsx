import React from 'react';
import { useTasks } from '../contexts/TaskContext';
import { CheckCircle2, Circle, Trash2, Plus, Pencil, Repeat } from 'lucide-react';
import { TIME_BLOCKS } from '../utils/timeBlocks';
import { timeToMinutes } from '../utils/dateUtils';

export default function TimeBlocksView({ onOpenNewTask, onEditTask }) {
  const { getTasksForDate, selectedDate, loading, tasksLoaded, toggleTaskCompletion, deleteTask } = useTasks();

  const activeTasks = getTasksForDate(selectedDate);

  if (loading && !tasksLoaded) {
    return (
      <div className="px-4 py-12 text-center text-slate-400 text-sm font-medium">
        Loading your tasks...
      </div>
    );
  }

  return (
    <div className="px-4 pb-24 space-y-4">
      {TIME_BLOCKS.map(block => {
        const blockTasks = activeTasks
          .filter(t => t.time_block === block.id)
          .sort((a, b) => timeToMinutes(a.reminder_time) - timeToMinutes(b.reminder_time));

        return (
          <div key={block.id} className={`rounded-2xl border ${block.color} overflow-hidden shadow-sm`}>
            <div className="flex items-center justify-between px-4 py-3 bg-white/50 backdrop-blur-sm border-b border-black/5">
              <div className="flex items-center gap-2">
                <span className="text-xl">{block.icon}</span>
                <h3 className="font-bold">{block.label}</h3>
              </div>
              <button
                onClick={() => onOpenNewTask(block.id)}
                className="p-1.5 rounded-lg hover:bg-black/5 transition-colors"
              >
                <Plus size={18} />
              </button>
            </div>

            <div className="p-2 space-y-2">
              {blockTasks.length === 0 ? (
                <div className="py-4 text-center opacity-60 text-sm font-medium">
                  No tasks scheduled.
                </div>
              ) : (
                blockTasks.map(task => (
                  <TaskCard
                    key={task.id}
                    task={task}
                    onToggle={() => toggleTaskCompletion(task.id, selectedDate)}
                    onDelete={deleteTask}
                    onEdit={onEditTask}
                  />
                ))
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function TaskCard({ task, onToggle, onDelete, onEdit }) {
  return (
    <div
      className={`flex items-start gap-3 p-3 rounded-xl bg-white shadow-sm border transition-all ${
        task.is_completed ? 'opacity-60 border-transparent' : 'border-slate-100'
      }`}
    >
      <button
        onClick={onToggle}
        className="mt-0.5 flex-shrink-0 text-slate-400 hover:text-brand-500 transition-colors"
      >
        {task.is_completed ? <CheckCircle2 className="text-brand-500" size={22} /> : <Circle size={22} />}
      </button>

      <div className="flex-1 min-w-0">
        <p className={`font-semibold text-slate-800 ${task.is_completed ? 'line-through' : ''}`}>
          {task.title}
        </p>
        <div className="flex items-center gap-2 mt-1.5 flex-wrap">
          {task.is_recurring && (
            <span
              className={`inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full ${
                (task.recurrence_pattern || '').toLowerCase() === 'yearly'
                  ? 'text-pink-700 bg-pink-50 border border-pink-200/70'
                  : 'text-purple-700 bg-purple-50 border border-purple-200/60'
              }`}
            >
              {(task.recurrence_pattern || '').toLowerCase() === 'yearly' ? (
                <>🎂 Yearly</>
              ) : (
                <>
                  <Repeat size={10} /> {task.recurrence_pattern === 'daily' ? 'Daily' : task.recurrence_pattern}
                </>
              )}
            </span>
          )}
          {task.reminder_time && (
            <span className="text-[10px] font-bold text-slate-500 bg-slate-100 px-2 py-0.5 rounded-full">
              🔔 {task.reminder_time}
            </span>
          )}
        </div>
      </div>

      <div className="flex flex-col gap-1 flex-shrink-0">
        <button
          onClick={() => onEdit(task)}
          className="p-1.5 text-slate-300 hover:text-brand-500 hover:bg-slate-50 rounded-lg transition-colors"
        >
          <Pencil size={16} />
        </button>
        <button
          onClick={() => onDelete(task.id)}
          className="p-1.5 text-slate-300 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors"
        >
          <Trash2 size={16} />
        </button>
      </div>
    </div>
  );
}
