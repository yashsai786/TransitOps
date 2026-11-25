import { useState } from 'react';
import { Activity, RefreshCw, AlertCircle } from 'lucide-react';

const SERIES_CONFIG = [
  { key: 'created', label: 'Created', color: '#94a3b8', dot: 'bg-slate-400' },
  { key: 'dispatched', label: 'Dispatched', color: '#0ea5e9', dot: 'bg-sky-500' },
  { key: 'completed', label: 'Completed', color: '#10b981', dot: 'bg-emerald-500' },
  { key: 'cancelled', label: 'Cancelled', color: '#f43f5e', dot: 'bg-rose-500' }
];

const formatBucketTick = (bucket, granularity) => {
  if (!bucket?.startDate) return '';
  if (granularity === 'week' && bucket.startDate !== bucket.endDate) {
    return bucket.startDate.slice(5);
  }
  return bucket.startDate.slice(5);
};

export const TripActivityChart = ({
  data,
  loading = false,
  error = null,
  onRetry
}) => {
  const [visibleSeries, setVisibleSeries] = useState({
    created: true,
    dispatched: true,
    completed: true,
    cancelled: true
  });

  const buckets = Array.isArray(data?.buckets) ? data.buckets : [];
  const totals = data?.totals || { created: 0, dispatched: 0, completed: 0, cancelled: 0 };
  const activeKeys = SERIES_CONFIG.filter((s) => visibleSeries[s.key]).map((s) => s.key);

  const toggleSeries = (key) => {
    setVisibleSeries((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      if (!Object.values(next).some(Boolean)) {
        return prev;
      }
      return next;
    });
  };

  // Compute chart coordinate system
  const svgWidth = 760;
  const svgHeight = 230;
  const padLeft = 36;
  const padRight = 16;
  const padTop = 16;
  const padBottom = 30;
  const plotWidth = svgWidth - padLeft - padRight;
  const plotHeight = svgHeight - padTop - padBottom;

  const maxBucketValue = buckets.reduce((max, b) => {
    let localMax = max;
    for (const k of activeKeys) {
      if ((b[k] || 0) > localMax) localMax = b[k] || 0;
    }
    return localMax;
  }, 0);

  const yMax = Math.max(4, Math.ceil(maxBucketValue / 4) * 4);
  const yTicks = [0, Math.round(yMax / 2), yMax];

  const getX = (idx) => {
    if (buckets.length <= 1) return padLeft + plotWidth / 2;
    return padLeft + (idx / (buckets.length - 1)) * plotWidth;
  };
  const getY = (val) => padTop + plotHeight - (val / yMax) * plotHeight;

  const totalEvents =
    totals.created + totals.dispatched + totals.completed + totals.cancelled;

  const labelStep = buckets.length > 10 ? Math.ceil(buckets.length / 8) : 1;

  return (
    <section
      aria-label="Historical Trip Activity Trend"
      className="rounded-xl bg-slate-900/80 border border-slate-800 p-5 space-y-4"
    >
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Activity className="w-4 h-4 text-sky-400" />
            <h3 className="text-sm font-semibold text-white">Historical Trip Activity Trend</h3>
          </div>
          <p className="text-[11px] text-slate-400 mt-0.5">
            Recorded lifecycle events (trips) from stored timestamps ({data?.startDate || '—'} to{' '}
            {data?.endDate || '—'}, {data?.granularity === 'week' ? 'weekly' : 'daily'} buckets,{' '}
            {data?.timezone || 'UTC'})
          </p>
        </div>

        {/* Interactive Series Toggles */}
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Toggle trip activity series">
          {SERIES_CONFIG.map((series) => {
            const active = visibleSeries[series.key];
            return (
              <button
                key={series.key}
                type="button"
                onClick={() => toggleSeries(series.key)}
                aria-pressed={active}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-medium border transition-colors ${
                  active
                    ? 'bg-slate-950 border-slate-700 text-slate-200'
                    : 'bg-slate-950/40 border-slate-800/60 text-slate-500'
                }`}
              >
                <span className={`w-2 h-2 rounded-full ${series.dot}`} aria-hidden="true" />
                <span>{series.label}</span>
                <span className="font-mono text-slate-400">
                  ({(totals[series.key] || 0).toLocaleString()})
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {loading && !data && (
        <div className="h-56 rounded-lg bg-slate-950/60 border border-slate-800 animate-pulse" aria-busy="true" />
      )}

      {!loading && error && (
        <div className="rounded-lg bg-rose-500/10 border border-rose-500/25 p-4 flex items-center justify-between gap-3 text-xs text-rose-200">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>{error.message || 'Unable to load historical trip activity chart.'}</span>
          </div>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-rose-500/20 hover:bg-rose-500/30 text-rose-100 font-medium shrink-0"
            >
              <RefreshCw className="w-3 h-3" />
              <span>Retry</span>
            </button>
          )}
        </div>
      )}

      {!error && data && (
        <>
          <div className="w-full overflow-x-auto">
            <svg
              viewBox={`0 0 ${svgWidth} ${svgHeight}`}
              className="w-full min-w-[540px] h-56"
              role="img"
              aria-label={`Historical trip activity chart showing ${totals.created} created, ${totals.dispatched} dispatched, ${totals.completed} completed, and ${totals.cancelled} cancelled trips`}
            >
              {/* Horizontal Grid Lines & Y-Axis Ticks */}
              {yTicks.map((tick) => {
                const y = getY(tick);
                return (
                  <g key={tick}>
                    <line
                      x1={padLeft}
                      y1={y}
                      x2={svgWidth - padRight}
                      y2={y}
                      stroke="#1e293b"
                      strokeDasharray="3 3"
                    />
                    <text
                      x={padLeft - 6}
                      y={y + 3}
                      textAnchor="end"
                      className="fill-slate-500 font-mono"
                      style={{ fontSize: '10px' }}
                    >
                      {tick}
                    </text>
                  </g>
                );
              })}

              {/* X-Axis Labels */}
              {buckets.map((bucket, idx) => {
                if (idx % labelStep !== 0 && idx !== buckets.length - 1) return null;
                const x = getX(idx);
                return (
                  <text
                    key={bucket.key}
                    x={x}
                    y={svgHeight - 8}
                    textAnchor="middle"
                    className="fill-slate-500 font-mono"
                    style={{ fontSize: '10px' }}
                  >
                    {formatBucketTick(bucket, data.granularity)}
                  </text>
                );
              })}

              {/* Series Polylines & Data Points */}
              {SERIES_CONFIG.filter((s) => visibleSeries[s.key]).map((series) => {
                const points = buckets
                  .map((b, idx) => `${getX(idx)},${getY(b[series.key] || 0)}`)
                  .join(' ');
                return (
                  <g key={series.key}>
                    {buckets.length > 1 && (
                      <polyline
                        fill="none"
                        stroke={series.color}
                        strokeWidth="2"
                        strokeLinejoin="round"
                        strokeLinecap="round"
                        points={points}
                      />
                    )}
                    {buckets.map((b, idx) => {
                      const val = b[series.key] || 0;
                      return (
                        <circle
                          key={`${series.key}-${b.key}`}
                          cx={getX(idx)}
                          cy={getY(val)}
                          r={val > 0 || buckets.length === 1 ? 3.5 : 2}
                          fill={series.color}
                        >
                          <title>{`${b.label} — ${series.label}: ${val}`}</title>
                        </circle>
                      );
                    })}
                  </g>
                );
              })}
            </svg>
          </div>

          {totalEvents === 0 && (
            <p className="text-[11px] text-slate-400">
              No trip lifecycle events were recorded for the selected filters and date range.
            </p>
          )}
        </>
      )}
    </section>
  );
};
