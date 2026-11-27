import {
  IndianRupee,
  Fuel,
  Wrench,
  Receipt,
  Gauge,
  Route,
  TrendingUp,
  BadgeIndianRupee
} from 'lucide-react';

const formatInr = (value) => {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return 'Not Available';
  }
  return `₹${value.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })}`;
};

export const FinancialKpiCards = ({
  costSummary,
  fuelSummary,
  fleetRoi,
  canViewFinance = false,
  loading = false
}) => {
  if (loading && !costSummary && !fuelSummary) {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4" aria-busy="true">
        {Array.from({ length: 8 }).map((_, idx) => (
          <div
            key={idx}
            className="h-28 rounded-xl bg-slate-900/70 border border-slate-800 animate-pulse"
          />
        ))}
      </div>
    );
  }

  const cards = [];

  if (costSummary) {
    cards.push(
      {
        title: 'Total Operating Cost',
        value: formatInr(costSummary.totalOperatingCost),
        subtext: `${costSummary.totalVehiclesEvaluated ?? 0} vehicle(s) in scope`,
        icon: IndianRupee,
        color: 'text-sky-400',
        bg: 'bg-sky-500/10',
        border: 'border-sky-500/20'
      },
      {
        title: 'Fuel Expenditure',
        value: formatInr(costSummary.fuelPurchaseCost),
        subtext: `${costSummary.includedRecordCounts?.fuelLogs ?? 0} FuelLog record(s)`,
        icon: Fuel,
        color: 'text-amber-400',
        bg: 'bg-amber-500/10',
        border: 'border-amber-500/20'
      },
      {
        title: 'Maintenance Expenditure',
        value: formatInr(costSummary.maintenanceExpenseCost),
        subtext: `${costSummary.includedRecordCounts?.maintenanceExpenses ?? 0} verified maintenance expense(s)`,
        icon: Wrench,
        color: 'text-indigo-400',
        bg: 'bg-indigo-500/10',
        border: 'border-indigo-500/20'
      },
      {
        title: 'Other Operational Expenses',
        value: formatInr(costSummary.otherOperationalExpenseCost),
        subtext: `${costSummary.includedRecordCounts?.otherExpenses ?? 0} toll, permit, insurance & other record(s)`,
        icon: Receipt,
        color: 'text-emerald-400',
        bg: 'bg-emerald-500/10',
        border: 'border-emerald-500/20'
      }
    );
  }

  if (fuelSummary) {
    cards.push({
      title: 'Fleet Fuel Efficiency',
      value:
        fuelSummary.fleetFuelEfficiency !== null && fuelSummary.fleetFuelEfficiency !== undefined
          ? `${fuelSummary.fleetFuelEfficiency} km/L`
          : 'Not Available',
      subtext: `${fuelSummary.eligibleTrips ?? 0} eligible · ${fuelSummary.excludedTrips ?? 0} excluded trip(s)`,
      icon: Gauge,
      color: 'text-sky-400',
      bg: 'bg-sky-500/10',
      border: 'border-sky-500/20'
    });
  }

  if (costSummary) {
    cards.push({
      title: 'Cost per Kilometre',
      value:
        costSummary.costPerKilometre !== null && costSummary.costPerKilometre !== undefined
          ? `₹${costSummary.costPerKilometre.toLocaleString('en-IN', {
              minimumFractionDigits: 2,
              maximumFractionDigits: 2
            })}/km`
          : 'Not Available',
      subtext: `${(costSummary.totalMeasuredDistance ?? 0).toLocaleString()} km measured distance`,
      icon: Route,
      color: 'text-slate-300',
      bg: 'bg-slate-800/70',
      border: 'border-slate-700'
    });
  }

  if (canViewFinance && costSummary) {
    cards.push({
      title: 'Actual Revenue',
      value: formatInr(costSummary.totalRevenue),
      subtext:
        costSummary.totalRevenue !== null
          ? `${costSummary.includedRecordCounts?.tripsWithRevenue ?? 0} / ${costSummary.includedRecordCounts?.completedTrips ?? 0} trips with revenue`
          : `${costSummary.includedRecordCounts?.tripsWithRevenue ?? 0} of ${costSummary.includedRecordCounts?.completedTrips ?? 0} completed trips have recorded revenue`,
      icon: BadgeIndianRupee,
      color: 'text-emerald-400',
      bg: 'bg-emerald-500/10',
      border: 'border-emerald-500/20'
    });
  }

  if (canViewFinance && fleetRoi) {
    const roiVal = fleetRoi.calculable && fleetRoi.percentage !== null
      ? `${fleetRoi.percentage > 0 ? '+' : ''}${fleetRoi.percentage}%`
      : 'Not Available';
    const roiColor =
      !fleetRoi.calculable || fleetRoi.percentage === null
        ? 'text-slate-300'
        : fleetRoi.percentage > 0
          ? 'text-emerald-400'
          : fleetRoi.percentage < 0
            ? 'text-rose-400'
            : 'text-slate-300';

    cards.push({
      title: `Fleet ROI (${fleetRoi.periodLabel || 'Scope'})`,
      value: roiVal,
      subtext: fleetRoi.calculable
        ? `${fleetRoi.includedVehicles} vehicle(s) · ((Rev - Fuel - Maint) / Acq) × 100`
        : fleetRoi.unavailableReason || 'Insufficient financial/revenue coverage',
      icon: TrendingUp,
      color: roiColor,
      bg: 'bg-slate-800/70',
      border: 'border-slate-700'
    });
  }

  if (cards.length === 0) {
    return null;
  }

  return (
    <section aria-label="Financial KPIs" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
      {cards.map((card) => {
        const Icon = card.icon;
        return (
          <div
            key={card.title}
            className="p-5 rounded-xl bg-slate-900/80 border border-slate-800/90 shadow-sm flex flex-col justify-between"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-400">{card.title}</span>
              <div className={`p-2 rounded-lg ${card.bg} ${card.border} border shrink-0`}>
                <Icon className={`w-4 h-4 ${card.color}`} />
              </div>
            </div>
            <div className="mt-4">
              <div className="text-xl font-bold text-white tracking-tight font-mono">
                {card.value}
              </div>
              <div className="text-[11px] text-slate-400 mt-1 font-medium">
                {card.subtext}
              </div>
            </div>
          </div>
        );
      })}
    </section>
  );
};
