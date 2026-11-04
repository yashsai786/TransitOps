/**
 * Reusable 0–100 numeric + progress bar indicator for driver safety scores.
 * Renders only factual backend values without arbitrary status labels.
 */
export const SafetyScoreBar = ({ score, align = 'left' }) => {
  if (typeof score !== 'number' || !Number.isFinite(score)) {
    return <span className="text-xs text-slate-500 font-mono">—</span>;
  }

  const clampedScore = Math.min(100, Math.max(0, Math.round(score)));
  const fillClass =
    clampedScore >= 80
      ? 'bg-emerald-500'
      : clampedScore >= 50
        ? 'bg-sky-500'
        : 'bg-amber-500';

  return (
    <div
      className={`min-w-[96px] space-y-1 ${
        align === 'right' ? 'ml-auto text-right' : ''
      }`}
    >
      <div className="flex items-center justify-between gap-2 text-[11px] font-mono text-slate-200">
        <span>{clampedScore}</span>
        <span className="text-slate-500">/ 100</span>
      </div>
      <div
        role="progressbar"
        aria-label={`Safety score ${clampedScore} out of 100`}
        aria-valuenow={clampedScore}
        aria-valuemin={0}
        aria-valuemax={100}
        className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden"
      >
        <div
          className={`h-full rounded-full transition-all duration-300 ${fillClass}`}
          style={{ width: `${clampedScore}%` }}
        />
      </div>
    </div>
  );
};
