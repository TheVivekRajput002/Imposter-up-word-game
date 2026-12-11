'use client';

import { useCallback, useEffect, useState } from 'react';
import { Eye, EyeOff, ShieldCheck, VenetianMask } from 'lucide-react';
import type { PrivateRoundInfo } from '@/shared/types';

interface RevealCardProps {
  info: PrivateRoundInfo;
  compact?: boolean;
  onFirstReveal?: () => void;
}

export function RevealCard({
  info,
  compact = false,
  onFirstReveal,
}: RevealCardProps) {
  const [holding, setHolding] = useState(false);

  const stopHolding = useCallback(() => {
    setHolding(false);
  }, []);

  useEffect(() => {
    window.addEventListener('blur', stopHolding);
    window.addEventListener('pointerup', stopHolding);
    window.addEventListener('pointercancel', stopHolding);
    return () => {
      window.removeEventListener('blur', stopHolding);
      window.removeEventListener('pointerup', stopHolding);
      window.removeEventListener('pointercancel', stopHolding);
    };
  }, [stopHolding]);

  const startHolding = () => {
    setHolding(true);
    onFirstReveal?.();
  };

  if (compact) {
    return (
      <button
        type="button"
        onPointerDown={startHolding}
        onPointerUp={stopHolding}
        onPointerLeave={stopHolding}
        onPointerCancel={stopHolding}
        onContextMenu={(e) => e.preventDefault()}
        className="flex min-h-[48px] w-full select-none items-center justify-center gap-2.5 rounded-xl border border-slate-700 bg-slate-800/80 px-4 py-3 text-sm font-semibold text-slate-100 transition active:scale-[0.99] active:border-indigo-400"
      >
        {holding ? (
          info.role === 'crew' ? (
            <>
              <ShieldCheck className="h-4 w-4 text-emerald-400" />
              <span className="text-emerald-300">Word: {info.word}</span>
            </>
          ) : (
            <>
              <VenetianMask className="h-4 w-4 text-rose-400" />
              <span className="text-rose-300">
                Imposter{info.hint ? ` · Hint: ${info.hint}` : ''}
              </span>
            </>
          )
        ) : (
          <>
            <Eye className="h-4 w-4 text-indigo-400" />
            <span>Hold to peek at my word</span>
          </>
        )}
      </button>
    );
  }

  return (
    <div
      role="button"
      tabIndex={0}
      aria-label="Hold to reveal your secret role"
      onPointerDown={startHolding}
      onPointerUp={stopHolding}
      onPointerLeave={stopHolding}
      onPointerCancel={stopHolding}
      onKeyDown={(e) => {
        if (e.key === ' ' || e.key === 'Enter') {
          e.preventDefault();
          startHolding();
        }
      }}
      onKeyUp={(e) => {
        if (e.key === ' ' || e.key === 'Enter') {
          e.preventDefault();
          stopHolding();
        }
      }}
      onContextMenu={(e) => e.preventDefault()}
      className={`relative flex min-h-[240px] w-full cursor-pointer select-none flex-col items-center justify-center rounded-2xl border-2 p-6 text-center transition-all duration-150 ${
        holding
          ? info.role === 'imposter'
            ? 'scale-[0.99] border-rose-500/80 bg-gradient-to-b from-rose-950/90 to-slate-900 shadow-lg shadow-rose-950/50'
            : 'scale-[0.99] border-emerald-500/80 bg-gradient-to-b from-emerald-950/80 to-slate-900 shadow-lg shadow-emerald-950/50'
          : 'border-indigo-500/40 bg-gradient-to-b from-slate-800/90 to-slate-900/95 hover:border-indigo-400/70'
      }`}
    >
      {holding ? (
        info.role === 'crew' ? (
          <div className="space-y-3">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-500/20 text-emerald-400">
              <ShieldCheck className="h-7 w-7" />
            </div>
            <p className="text-xs font-semibold uppercase tracking-widest text-emerald-400">
              Crew Member · {info.category}
            </p>
            <p className="text-3xl font-extrabold tracking-tight text-white">
              {info.word}
            </p>
            <p className="text-xs text-slate-300">
              Give a clue without saying the word.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-rose-500/20 text-rose-400">
              <VenetianMask className="h-7 w-7" />
            </div>
            <p className="text-xs font-semibold uppercase tracking-widest text-rose-400">
              Secret Role
            </p>
            <p className="text-2xl font-extrabold tracking-tight text-white">
              You are the imposter
            </p>
            {info.hint ? (
              <div className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/40 bg-amber-500/15 px-3 py-1 text-xs font-semibold text-amber-200">
                <span>Category hint: {info.hint}</span>
              </div>
            ) : (
              <p className="text-xs text-slate-300">
                Blend in and figure out the secret word!
              </p>
            )}
          </div>
        )
      ) : (
        <div className="space-y-3">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-indigo-500/20 text-indigo-300">
            <EyeOff className="h-7 w-7" />
          </div>
          <p className="text-lg font-bold text-white">Hold to reveal</p>
          <p className="max-w-[240px] text-xs text-slate-400">
            Make sure no one else is looking at your screen. Release to hide.
          </p>
        </div>
      )}
    </div>
  );
}
