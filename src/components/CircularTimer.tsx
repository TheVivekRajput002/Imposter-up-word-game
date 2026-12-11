'use client';

import { useEffect, useState } from 'react';
import { Pause, Play, RotateCcw } from 'lucide-react';

interface CircularTimerProps {
  totalSeconds: number;
  label?: string;
}

export function CircularTimer({
  totalSeconds,
  label = 'Discussion Time',
}: CircularTimerProps) {
  const [remainingMs, setRemainingMs] = useState(totalSeconds * 1000);
  const [running, setRunning] = useState(true);

  useEffect(() => {
    setRemainingMs(totalSeconds * 1000);
    setRunning(true);
  }, [totalSeconds]);

  useEffect(() => {
    if (!running || remainingMs <= 0) return;
    let last = Date.now();
    const id = setInterval(() => {
      const now = Date.now();
      const delta = now - last;
      last = now;
      setRemainingMs((prev) => Math.max(0, prev - delta));
    }, 100);
    return () => clearInterval(id);
  }, [running, remainingMs <= 0]);

  const totalMs = Math.max(1000, totalSeconds * 1000);
  const progress = Math.max(0, Math.min(1, remainingMs / totalMs));
  const remainingSec = Math.ceil(remainingMs / 1000);
  const mins = Math.floor(remainingSec / 60);
  const secs = remainingSec % 60;
  const formatted = `${mins}:${secs.toString().padStart(2, '0')}`;

  const isUrgent = remainingSec <= 15 && remainingSec > 0;
  const isFinished = remainingSec === 0;

  const size = 184;
  const strokeWidth = 10;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - progress);

  const ringColor = isFinished
    ? 'stroke-rose-500'
    : isUrgent
    ? 'stroke-amber-400'
    : 'stroke-indigo-500';

  return (
    <div className="flex flex-col items-center gap-3">
      <div className="relative flex items-center justify-center">
        <svg
          width={size}
          height={size}
          viewBox={`0 0 ${size} ${size}`}
          className="-rotate-90"
          role="img"
          aria-label={`${label}: ${formatted} remaining`}
        >
          {/* Background Track */}
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            strokeWidth={strokeWidth}
            className="stroke-slate-800"
          />
          {/* Animated Progress Ring */}
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
            className={`${ringColor} transition-[stroke-dashoffset,stroke] duration-150 ease-linear`}
          />
        </svg>

        <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="text-[11px] font-bold uppercase tracking-widest text-slate-400">
            {isFinished ? "Time's up" : label}
          </span>
          <span
            className={`mt-0.5 font-mono text-4xl font-black tabular-nums ${
              isFinished
                ? 'text-rose-400'
                : isUrgent
                ? 'text-amber-300'
                : 'text-white'
            }`}
          >
            {formatted}
          </span>
          {!running && !isFinished && (
            <span className="mt-1 rounded-full bg-slate-800 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-slate-300">
              Paused
            </span>
          )}
        </div>
      </div>

      {/* Controls */}
      <div className="flex items-center gap-2">
        {!isFinished && (
          <button
            type="button"
            onClick={() => setRunning((r) => !r)}
            className="flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800/80 px-3.5 text-xs font-semibold text-slate-200 transition hover:bg-slate-700"
          >
            {running ? (
              <>
                <Pause className="h-3.5 w-3.5" />
                <span>Pause</span>
              </>
            ) : (
              <>
                <Play className="h-3.5 w-3.5 fill-current" />
                <span>Resume</span>
              </>
            )}
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            setRemainingMs(totalSeconds * 1000);
            setRunning(true);
          }}
          className="flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900 px-3 text-xs font-semibold text-slate-300 transition hover:border-slate-700 hover:text-white"
          aria-label="Reset timer"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          <span>Reset</span>
        </button>
      </div>
    </div>
  );
}
