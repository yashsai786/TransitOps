import Driver from '../models/Driver.js';
import Trip from '../models/Trip.js';

export const DEFAULT_LICENSE_WARNING_DAYS = 30;
export const COMPLIANCE_STATUSES = {
  VALID: 'Valid',
  EXPIRING_SOON: 'Expiring Soon',
  EXPIRED: 'Expired'
};

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/**
 * Resolve configured application timezone (defaults to UTC).
 */
export const getApplicationTimezone = () => {
  const tz = process.env.APP_TIMEZONE?.trim();
  if (!tz) {
    return 'UTC';
  }
  try {
    Intl.DateTimeFormat('en-CA', { timeZone: tz });
    return tz;
  } catch {
    return 'UTC';
  }
};

/**
 * Resolve configurable warning threshold in days (default: 30 days).
 */
export const getLicenseWarningDays = () => {
  const raw = process.env.LICENSE_EXPIRY_WARNING_DAYS;
  if (raw !== undefined && /^\d+$/.test(String(raw).trim())) {
    const parsed = Number.parseInt(String(raw).trim(), 10);
    if (Number.isSafeInteger(parsed) && parsed >= 1 && parsed <= 365) {
      return parsed;
    }
  }
  return DEFAULT_LICENSE_WARNING_DAYS;
};

/**
 * Extract calendar date parts (year, month, day) in the configured application timezone
 * and return a UTC-midnight timestamp representing that calendar date.
 * Calendar-date expiry policy: a licence remains valid through the end of its stated expiry date.
 */
const toCalendarUtcMidnightMs = (dateInput, timeZone = getApplicationTimezone()) => {
  const date = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(date.getTime())) {
    return null;
  }

  // For UTC date-only inputs stored at 00:00:00Z, preserve the stated UTC calendar date
  // when evaluating against today's calendar date in the configured application timezone.
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  });

  const parts = formatter.formatToParts(date);
  const year = Number(parts.find((p) => p.type === 'year')?.value);
  const month = Number(parts.find((p) => p.type === 'month')?.value);
  const day = Number(parts.find((p) => p.type === 'day')?.value);

  if (!Number.isFinite(year) || !Number.isFinite(month) || !Number.isFinite(day)) {
    return null;
  }

  return Date.UTC(year, month - 1, day);
};

const getUtcCalendarMsForStoredExpiry = (expiryInput) => {
  const date = expiryInput instanceof Date ? expiryInput : new Date(expiryInput);
  if (Number.isNaN(date.getTime())) {
    return null;
  }
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
};

/**
 * Derive licence compliance classification dynamically from licenseExpiryDate.
 * Policy: A licence remains valid through its stated calendar expiry date (daysUntilExpiry >= 0).
 *
 * @param {Date | string} licenseExpiryDate
 * @param {Date} [referenceDate=new Date()]
 * @param {number} [warningDays]
 * @returns {{ licenseCompliance: string, daysUntilExpiry: number | null, isLicenseExpired: boolean }}
 */
export const evaluateLicenseCompliance = (
  licenseExpiryDate,
  referenceDate = new Date(),
  warningDays = getLicenseWarningDays()
) => {
  const expiryMs = getUtcCalendarMsForStoredExpiry(licenseExpiryDate);
  const todayMs = toCalendarUtcMidnightMs(referenceDate);

  if (expiryMs === null || todayMs === null) {
    return {
      licenseCompliance: COMPLIANCE_STATUSES.EXPIRED,
      daysUntilExpiry: null,
      isLicenseExpired: true
    };
  }

  const daysUntilExpiry = Math.round((expiryMs - todayMs) / MS_PER_DAY);
  const isLicenseExpired = daysUntilExpiry < 0;

  let licenseCompliance = COMPLIANCE_STATUSES.VALID;
  if (isLicenseExpired) {
    licenseCompliance = COMPLIANCE_STATUSES.EXPIRED;
  } else if (daysUntilExpiry <= warningDays) {
    licenseCompliance = COMPLIANCE_STATUSES.EXPIRING_SOON;
  }

  return {
    licenseCompliance,
    daysUntilExpiry,
    isLicenseExpired
  };
};

/**
 * Build MongoDB query filter for compliance status using the indexed licenseExpiryDate field.
 * Mirrors the exact calendar-date policy used by evaluateLicenseCompliance.
 *
 * @param {string} complianceStatus - 'Valid' | 'Expiring Soon' | 'Expired'
 * @param {Date} [referenceDate=new Date()]
 * @param {number} [warningDays]
 * @returns {Object}
 */
export const buildComplianceDateFilter = (
  complianceStatus,
  referenceDate = new Date(),
  warningDays = getLicenseWarningDays()
) => {
  const todayStartMs = toCalendarUtcMidnightMs(referenceDate);
  const todayStart = new Date(todayStartMs);
  const warningCutoffEnd = new Date(todayStartMs + (warningDays + 1) * MS_PER_DAY - 1);

  switch (complianceStatus) {
    case COMPLIANCE_STATUSES.EXPIRED:
      return { licenseExpiryDate: { $lt: todayStart } };
    case COMPLIANCE_STATUSES.EXPIRING_SOON:
      return { licenseExpiryDate: { $gte: todayStart, $lte: warningCutoffEnd } };
    case COMPLIANCE_STATUSES.VALID:
      return { licenseExpiryDate: { $gt: warningCutoffEnd } };
    default:
      return {};
  }
};

/**
 * Build MongoDB query filter for non-expired licences (Valid or Expiring Soon)
 * using the indexed licenseExpiryDate field and centralized calendar-date policy.
 *
 * @param {Date} [referenceDate=new Date()]
 * @returns {Object}
 */
export const buildNonExpiredLicenseFilter = (referenceDate = new Date()) => {
  const todayStartMs = toCalendarUtcMidnightMs(referenceDate);
  return { licenseExpiryDate: { $gte: new Date(todayStartMs) } };
};

/**
 * Attach derived compliance and dispatch-eligibility telemetry to a plain driver object.
 * Uses the centralized compliance and eligibility evaluators so rules are never duplicated.
 * @param {Object} driver
 * @param {Date} [referenceDate=new Date()]
 * @param {{ hasActiveTrip?: boolean }} [options]
 * @returns {Object}
 */
export const attachComplianceMetadata = (
  driver,
  referenceDate = new Date(),
  options = {}
) => {
  if (!driver) {
    return driver;
  }

  const eligibility = evaluateDriverEligibility(driver, referenceDate, options);
  const compliance = eligibility.compliance || evaluateLicenseCompliance(driver.licenseExpiryDate, referenceDate);

  return {
    ...driver,
    ...compliance,
    licenseWarningDays: getLicenseWarningDays(),
    isDispatchEligible: eligibility.eligible,
    dispatchIneligibilityReasons: eligibility.reasons
  };
};

/**
 * Reusable dispatch-eligibility evaluator for future Trip Dispatch integration.
 * Does not perform trip assignment or assume universal vehicle-category compatibility.
 *
 * @param {Object | null} driver
 * @param {Date} [referenceDate=new Date()]
 * @param {{ hasActiveTrip?: boolean }} [options]
 * @returns {{ eligible: boolean, reasons: string[], compliance: Object | null, code?: string, note?: string }}
 */
export const evaluateDriverEligibility = (
  driver,
  referenceDate = new Date(),
  { hasActiveTrip = false } = {}
) => {
  if (!driver) {
    return {
      eligible: false,
      code: 'DRIVER_NOT_FOUND',
      reasons: ['Driver record does not exist.'],
      compliance: null
    };
  }

  const reasons = [];
  const compliance = evaluateLicenseCompliance(driver.licenseExpiryDate, referenceDate);

  if (driver.status === 'Suspended') {
    reasons.push('Driver status is Suspended.');
  } else if (driver.status === 'Off Duty') {
    reasons.push('Driver status is Off Duty.');
  } else if (driver.status === 'On Trip') {
    reasons.push('Driver is currently On Trip.');
  } else if (driver.status !== 'Available') {
    reasons.push(`Driver status "${driver.status}" is not eligible for dispatch.`);
  }

  if (hasActiveTrip && driver.status !== 'On Trip') {
    reasons.push('Driver has a conflicting active or pending trip assignment.');
  }

  if (compliance.isLicenseExpired) {
    reasons.push('Driver licence is expired.');
  }

  if (reasons.length > 0) {
    return {
      eligible: false,
      code: 'DRIVER_NOT_ELIGIBLE',
      reasons,
      compliance
    };
  }

  return {
    eligible: true,
    reasons: [],
    compliance,
    note: 'Eligible for dispatch subject to trip-specific vehicle and licence category compatibility.'
  };
};

/**
 * Lookup a driver by ID and evaluate dispatch eligibility including active trip conflicts.
 * @param {string} driverId
 * @param {Date} [referenceDate=new Date()]
 */
export const checkDriverDispatchEligibilityById = async (driverId, referenceDate = new Date()) => {
  const [driver, activeTrip] = await Promise.all([
    Driver.findById(driverId).lean(),
    Trip.exists({ driver: driverId, status: { $in: ['Draft', 'Dispatched'] } })
  ]);

  const evaluation = evaluateDriverEligibility(driver, referenceDate, {
    hasActiveTrip: Boolean(activeTrip)
  });

  return {
    driver,
    ...evaluation
  };
};
