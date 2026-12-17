import React, { useState } from 'react';
import { Settings, Moon } from 'lucide-react';

export default function Header({ onOpenSettings, onOpenEveningReview }) {
  const [logoFailed, setLogoFailed] = useState(false);

  return (
    <header className="bg-white border-b border-slate-200 px-4 py-3 sticky top-0 z-40 flex items-center justify-between shadow-sm">
      <div className="flex items-center gap-2">
        <div className="bg-brand-50 p-1.5 rounded-full border border-brand-100 flex items-center justify-center overflow-hidden w-10 h-10">
          {logoFailed ? (
            <span className="text-brand-600 font-bold">PT</span>
          ) : (
            <img
              src="/logo.png"
              alt="Logo"
              className="w-full h-full object-cover"
              onError={() => setLogoFailed(true)}
            />
          )}
        </div>
        <h1 className="font-bold text-xl text-slate-800 tracking-tight">PT planner</h1>
      </div>

      <div className="flex items-center gap-2">
        <button
          onClick={onOpenEveningReview}
          className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold flex items-center gap-1.5 transition-colors"
          title="Review Today's Unfinished Tasks"
        >
          <Moon size={15} className="text-brand-600" />
          <span>Review</span>
        </button>

        <button
          onClick={onOpenSettings}
          className="p-2 rounded-full hover:bg-slate-100 text-slate-500 transition-colors"
          title="Settings"
        >
          <Settings size={22} />
        </button>
      </div>
    </header>
  );
}
