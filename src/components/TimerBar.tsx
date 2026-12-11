'use client';

import { useEffect, useState } from 'react';
import { Clock } from 'lucide-react';

interface TimerBarProps {
  endsAt: number | null;
  serverTimeOffsetMs?: number;
  label?: string;
}

export function TimerBar({
  endsAt,
  serverTimeOffsetMs = 0,
  label,
}: TimerBarProps) {
  const [remainingSec, setRemainingSec] = useState<number>(() => {
    if (!endsAt) return 0;
    return Math.max(0, Math.ceil((endsAt - (Date.now() + serverTimeOffsetMs)) / 1000));
  });

  useEffect(() => {
    if (!endsAt) {
      setRemainingSec(0);
      return;
    }

    const update = () => {
      const serverNow = Date.now() + serverTimeOffsetMs;
      const diff = Math.max(0, Math.ceil((endsAt - serverNow) / 1000));
      setRemainingSec(diff);
    };

    update();
    const id = setInterval(update, 250);
    return () => clearInterval(id);
  }, [endsAt, serverTimeOffsetMs]);

  if (!endsAt) return null;

  const mins = Math.floor(remainingSec / 60);
  const secs = remainingSec % 60;
  const formatted = `${mins}:${secs.toString().padStart(2, '0')}`;
  const isUrgent = remainingSec <= 10;

  return (
    <div
      className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-sm font-medium transition-colors ${
        isUrgent
          ? 'border-rose-500/50 bg-rose-500/15 text-rose-200'
          : 'border-slate-700/80 bg-slate-800/70 text-slate-200'
      }`}
      role="timer"
      aria-live="off"
    >
      <span className="flex items-center gap-2">
        <Clock className={`h-4 w-4 ${isUrgent ? 'animate-pulse text-rose-400' : 'text-indigo-400'}`} />
        <span>{label ?? 'Time left'}</span>
      </span>
      <span className="font-mono text-base font-bold tabular-nums">
        {formatted}
      </span>
    </div>
  );
}
