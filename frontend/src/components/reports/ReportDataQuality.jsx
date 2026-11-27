import { AlertTriangle, CheckCircle2, Info } from 'lucide-react';

export const ReportDataQuality = ({
  reconciliation,
  fuelSummary,
  costSummary,
  fleetRoi
}) => {
  const notices = [];

  if (reconciliation && !reconciliation.isComplete) {
    for (const warning of reconciliation.warnings || []) {
      notices.push({
        level: 'warning',
        text: warning
      });
    }
  }

  if (fuelSummary && fuelSummary.excludedTrips > 0) {
    notices.push({
      level: 'info',
      text: `${fuelSummary.excludedTrips} completed trip(s) were excluded from fuel efficiency calculations due to missing/invalid actual distance or zero fuel consumed.`
    });
  }

  if (
    costSummary &&
    costSummary.includedRecordCounts?.completedTrips > 0 &&
    costSummary.includedRecordCounts?.tripsWithRevenue <
      costSummary.includedRecordCounts?.completedTrips
  ) {
    const missingRev =
      costSummary.includedRecordCounts.completedTrips -
      costSummary.includedRecordCounts.tripsWithRevenue;
    notices.push({
      level: 'info',
      text: `${missingRev} of ${costSummary.includedRecordCounts.completedTrips} completed trip(s) lack recorded actualRevenue; unknown revenue is preserved as Not Available rather than defaulted to zero.`
    });
  }

  if (fleetRoi && !fleetRoi.calculable && fleetRoi.unavailableReason) {
    notices.push({
      level: 'info',
      text: `Fleet ROI withheld: ${fleetRoi.unavailableReason}`
    });
  }

  if (notices.length === 0 && !reconciliation) {
    return null;
  }

  const isAllClean = notices.length === 0 && reconciliation?.isComplete;

  return (
    <section
      aria-label="Report data quality and reconciliation status"
      className={`rounded-xl border p-4 space-y-2.5 ${
        reconciliation && !reconciliation.isComplete
          ? 'bg-amber-500/10 border-amber-500/30'
          : 'bg-slate-900/80 border-slate-800'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          {isAllClean ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          ) : (
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
          )}
          <h3 className="text-xs font-semibold text-white">
            {isAllClean
              ? 'Financial Reconciliation & Data Quality: Complete'
              : reconciliation && !reconciliation.isComplete
                ? 'Financial Reconciliation Required — Partial / Unreconciled Totals'
                : 'Data Completeness & Measurement Notices'}
          </h3>
        </div>
        {reconciliation && (
          <span
            className={`text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded border ${
              reconciliation.isComplete
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                : 'bg-amber-500/15 border-amber-500/35 text-amber-300'
            }`}
          >
            {reconciliation.status}
          </span>
        )}
      </div>

      {isAllClean ? (
        <p className="text-[11px] text-slate-400">
          All finalized maintenance costs, fuel logs, and operational expenses in the selected scope are reconciled with zero duplicate or ambiguous source records.
        </p>
      ) : (
        <ul className="space-y-1.5 text-[11px]">
          {notices.map((n, idx) => (
            <li
              key={idx}
              className={`flex items-start gap-2 ${
                n.level === 'warning' ? 'text-amber-200' : 'text-slate-300'
              }`}
            >
              <Info
                className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${
                  n.level === 'warning' ? 'text-amber-400' : 'text-sky-400'
                }`}
              />
              <span>{n.text}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
};
