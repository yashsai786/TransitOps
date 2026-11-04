import { ShieldCheck, AlertTriangle, ShieldAlert } from 'lucide-react';

const formatRemainingText = (daysUntilExpiry, licenseCompliance) => {
  if (typeof daysUntilExpiry !== 'number' || !Number.isFinite(daysUntilExpiry)) {
    return licenseCompliance === 'Expired' ? 'Expired' : '';
  }

  if (daysUntilExpiry < 0) {
    const overdueDays = Math.abs(daysUntilExpiry);
    return `Expired ${overdueDays} ${overdueDays === 1 ? 'day' : 'days'} ago`;
  }

  if (daysUntilExpiry === 0) {
    return 'Expires today';
  }

  if (daysUntilExpiry === 1) {
    return '1 day remaining';
  }

  return `${daysUntilExpiry} days remaining`;
};

const COMPLIANCE_STYLES = {
  Valid: {
    badgeClass: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/25',
    subtextClass: 'text-slate-400',
    Icon: ShieldCheck
  },
  'Expiring Soon': {
    badgeClass: 'bg-amber-500/10 text-amber-300 border-amber-500/30',
    subtextClass: 'text-amber-300/90',
    Icon: AlertTriangle
  },
  Expired: {
    badgeClass: 'bg-rose-500/10 text-rose-300 border-rose-500/30',
    subtextClass: 'text-rose-300',
    Icon: ShieldAlert
  }
};

/**
 * Displays backend-derived licence compliance classification, remaining days,
 * and expiry warning without duplicating date policy in the frontend.
 */
export const LicenseComplianceBadge = ({
  licenseCompliance,
  daysUntilExpiry,
  isLicenseExpired,
  licenseWarningDays = 30,
  compact = false
}) => {
  const effectiveStatus =
    licenseCompliance || (isLicenseExpired ? 'Expired' : 'Valid');
  const style = COMPLIANCE_STYLES[effectiveStatus] || COMPLIANCE_STYLES.Valid;
  const { Icon } = style;
  const remainingText = formatRemainingText(daysUntilExpiry, effectiveStatus);

  const warningHint =
    effectiveStatus === 'Expired'
      ? 'Expired licence — dispatch blocked until renewed'
      : effectiveStatus === 'Expiring Soon'
        ? `Upcoming expiry warning (within ${licenseWarningDays} days)`
        : '';

  return (
    <div className="space-y-1">
      <div className="flex flex-wrap items-center gap-1.5">
        <span
          title={warningHint || undefined}
          className={`inline-flex items-center gap-1 rounded-full border font-medium ${
            compact ? 'px-2 py-0.5 text-[10px]' : 'px-2.5 py-0.5 text-[11px]'
          } ${style.badgeClass}`}
        >
          <Icon className="w-3 h-3 shrink-0" />
          <span>{effectiveStatus}</span>
        </span>

        {remainingText && (
          <span className={`text-[11px] font-medium ${style.subtextClass}`}>
            {remainingText}
          </span>
        )}
      </div>

      {!compact && effectiveStatus === 'Expired' && (
        <p className="text-[11px] text-rose-400">
          Expired licence warning: ineligible for dispatch
        </p>
      )}
      {!compact && effectiveStatus === 'Expiring Soon' && (
        <p className="text-[11px] text-amber-300/80">
          Upcoming expiry within {licenseWarningDays}-day threshold
        </p>
      )}
    </div>
  );
};
