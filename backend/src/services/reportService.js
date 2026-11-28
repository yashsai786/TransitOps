import mongoose from 'mongoose';
import Vehicle from '../models/Vehicle.js';
import Trip from '../models/Trip.js';
import FuelLog from '../models/FuelLog.js';
import Expense from '../models/Expense.js';
import MaintenanceLog from '../models/MaintenanceLog.js';
import { PERMISSIONS } from '../config/roles.js';
import { AppError } from '../utils/AppError.js';
import { getApplicationTimezone } from '../utils/driverCompliance.js';
import { serializeCsv, sanitizeCsvText, formatCsvNumber } from '../utils/csvExport.js';

const VEHICLE_TYPES = Vehicle.schema.path('type')?.enumValues || [
  'Truck',
  'Van',
  'Bus',
  'Trailer',
  'Semi-Trailer',
  'Tanker',
  'Pickup'
];

const MAX_REPORT_RANGE_DAYS = 365;
const VALID_SORT_FIELDS = new Set([
  'fuelEfficiency',
  'totalDistance',
  'totalFuelConsumed',
  'completedTrips',
  'eligibleTrips',
  'registrationNumber',
  'purchaseCost'
]);

const roundTo = (value, decimals = 2) => {
  if (!Number.isFinite(value)) return null;
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
};

const formatDateKeyInTimezone = (date, timeZone) => {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  });
  const parts = formatter.formatToParts(date);
  const year = parts.find((p) => p.type === 'year')?.value;
  const month = parts.find((p) => p.type === 'month')?.value;
  const day = parts.find((p) => p.type === 'day')?.value;
  return `${year}-${month}-${day}`;
};

const parseIsoDateOnly = (rawDate, fieldName, timeZone) => {
  const str = String(rawDate).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
    const [y, m, d] = str.split('-').map(Number);
    const check = new Date(Date.UTC(y, m - 1, d));
    if (
      check.getUTCFullYear() !== y ||
      check.getUTCMonth() !== m - 1 ||
      check.getUTCDate() !== d
    ) {
      throw new AppError(`${fieldName} is not a valid calendar date.`, 400, 'VALIDATION_ERROR');
    }
    return str;
  }

  const parsed = new Date(str);
  if (Number.isNaN(parsed.getTime())) {
    throw new AppError(
      `${fieldName} must be a valid ISO date (YYYY-MM-DD).`,
      400,
      'VALIDATION_ERROR'
    );
  }
  return formatDateKeyInTimezone(parsed, timeZone);
};

const parseDateKeyToUtcRange = (dateKey, timeZone, endOfDay = false) => {
  const [y, m, d] = dateKey.split('-').map(Number);
  const targetLocalMs = Date.UTC(
    y,
    m - 1,
    d,
    endOfDay ? 23 : 0,
    endOfDay ? 59 : 0,
    endOfDay ? 59 : 0,
    endOfDay ? 999 : 0
  );
  let utcGuess = targetLocalMs;
  for (let i = 0; i < 2; i += 1) {
    const guessDate = new Date(utcGuess);
    const fmt = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23'
    });
    const parts = fmt.formatToParts(guessDate);
    const gy = Number(parts.find((p) => p.type === 'year')?.value);
    const gm = Number(parts.find((p) => p.type === 'month')?.value);
    const gd = Number(parts.find((p) => p.type === 'day')?.value);
    const gh = Number(parts.find((p) => p.type === 'hour')?.value);
    const gmin = Number(parts.find((p) => p.type === 'minute')?.value);
    const gs = Number(parts.find((p) => p.type === 'second')?.value);
    const observedLocalMs = Date.UTC(gy, gm - 1, gd, gh, gmin, gs, endOfDay ? 999 : 0);
    utcGuess += targetLocalMs - observedLocalMs;
  }
  return new Date(utcGuess);
};

const parseBoundedInteger = (raw, fieldName, defaultValue, min, max) => {
  if (raw === undefined || raw === null || String(raw).trim() === '') {
    return defaultValue;
  }
  const str = String(raw).trim();
  if (!/^\d+$/.test(str)) {
    throw new AppError(`${fieldName} must be a positive integer.`, 400, 'VALIDATION_ERROR');
  }
  const parsed = Number.parseInt(str, 10);
  if (!Number.isSafeInteger(parsed) || parsed < min || parsed > max) {
    throw new AppError(
      `${fieldName} must be an integer between ${min} and ${max}.`,
      400,
      'VALIDATION_ERROR'
    );
  }
  return parsed;
};

const validateFuelEfficiencyQuery = (rawQuery = {}) => {
  const timeZone = getApplicationTimezone();

  let vehicleType = null;
  if (
    rawQuery.vehicleType !== undefined &&
    rawQuery.vehicleType !== null &&
    String(rawQuery.vehicleType).trim() !== ''
  ) {
    const trimmed = String(rawQuery.vehicleType).trim();
    if (!VEHICLE_TYPES.includes(trimmed)) {
      throw new AppError(
        `Invalid vehicleType '${trimmed}'. Supported types: ${VEHICLE_TYPES.join(', ')}.`,
        400,
        'VALIDATION_ERROR'
      );
    }
    vehicleType = trimmed;
  }

  let vehicleId = null;
  let vehicleObjectId = null;
  if (
    rawQuery.vehicleId !== undefined &&
    rawQuery.vehicleId !== null &&
    String(rawQuery.vehicleId).trim() !== ''
  ) {
    const trimmed = String(rawQuery.vehicleId).trim();
    if (!mongoose.Types.ObjectId.isValid(trimmed)) {
      throw new AppError('Invalid vehicleId ObjectId format.', 400, 'VALIDATION_ERROR');
    }
    vehicleId = trimmed;
    vehicleObjectId = new mongoose.Types.ObjectId(trimmed);
  }

  const hasStart =
    rawQuery.startDate !== undefined &&
    rawQuery.startDate !== null &&
    String(rawQuery.startDate).trim() !== '';
  const hasEnd =
    rawQuery.endDate !== undefined &&
    rawQuery.endDate !== null &&
    String(rawQuery.endDate).trim() !== '';

  let startDate = null;
  let endDate = null;
  let rangeStartUtc = null;
  let rangeEndUtc = null;
  let trendGranularity = 'month';

  if (hasStart || hasEnd) {
    const todayKey = formatDateKeyInTimezone(new Date(), timeZone);
    endDate = hasEnd ? parseIsoDateOnly(rawQuery.endDate, 'endDate', timeZone) : todayKey;
    if (hasStart) {
      startDate = parseIsoDateOnly(rawQuery.startDate, 'startDate', timeZone);
    } else {
      const [ey, em, ed] = endDate.split('-').map(Number);
      const startDt = new Date(Date.UTC(ey, em - 1, ed - 29));
      startDate = startDt.toISOString().slice(0, 10);
    }

    if (startDate > endDate) {
      throw new AppError('startDate cannot be after endDate.', 400, 'VALIDATION_ERROR');
    }

    const [sy, sm, sd] = startDate.split('-').map(Number);
    const [ey, em, ed] = endDate.split('-').map(Number);
    const diffDays =
      Math.round((Date.UTC(ey, em - 1, ed) - Date.UTC(sy, sm - 1, sd)) / (24 * 60 * 60 * 1000)) +
      1;

    if (diffDays > MAX_REPORT_RANGE_DAYS + 1) {
      throw new AppError(
        `Date range cannot exceed ${MAX_REPORT_RANGE_DAYS} days.`,
        400,
        'VALIDATION_ERROR'
      );
    }

    rangeStartUtc = parseDateKeyToUtcRange(startDate, timeZone, false);
    rangeEndUtc = parseDateKeyToUtcRange(endDate, timeZone, true);
    trendGranularity = diffDays <= 31 ? 'day' : 'month';
  }

  const page = parseBoundedInteger(rawQuery.page, 'page', 1, 1, 10000);
  const limit = parseBoundedInteger(rawQuery.limit, 'limit', 20, 1, 100);

  const sortBy =
    rawQuery.sortBy !== undefined &&
    rawQuery.sortBy !== null &&
    String(rawQuery.sortBy).trim() !== ''
      ? String(rawQuery.sortBy).trim()
      : 'fuelEfficiency';

  if (!VALID_SORT_FIELDS.has(sortBy)) {
    throw new AppError(
      `Invalid sortBy '${sortBy}'. Supported fields: ${Array.from(VALID_SORT_FIELDS).join(', ')}.`,
      400,
      'VALIDATION_ERROR'
    );
  }

  const sortOrder =
    rawQuery.sortOrder !== undefined &&
    rawQuery.sortOrder !== null &&
    String(rawQuery.sortOrder).trim() !== ''
      ? String(rawQuery.sortOrder).trim().toLowerCase()
      : 'desc';

  if (sortOrder !== 'asc' && sortOrder !== 'desc') {
    throw new AppError("sortOrder must be 'asc' or 'desc'.", 400, 'VALIDATION_ERROR');
  }

  return {
    timeZone,
    vehicleType,
    vehicleId,
    vehicleObjectId,
    startDate,
    endDate,
    rangeStartUtc,
    rangeEndUtc,
    trendGranularity,
    page,
    limit,
    sortBy,
    sortOrder
  };
};

// MongoDB expression deriving reliable actual distance strictly from actualDistance or (finalOdometer - initialOdometer)
const BUILD_DERIVED_DISTANCE_EXPR = {
  $cond: [
    {
      $and: [
        { $isNumber: '$actualDistance' },
        { $gte: ['$actualDistance', 0] }
      ]
    },
    '$actualDistance',
    {
      $cond: [
        {
          $and: [
            { $isNumber: '$finalOdometer' },
            { $isNumber: '$initialOdometer' },
            { $gte: ['$finalOdometer', '$initialOdometer'] }
          ]
        },
        { $subtract: ['$finalOdometer', '$initialOdometer'] },
        null
      ]
    }
  ]
};

const BUILD_IS_ELIGIBLE_EXPR = {
  $and: [
    { $ne: ['$derivedDistance', null] },
    { $gte: ['$derivedDistance', 0] },
    { $isNumber: '$fuelConsumed' },
    { $gt: ['$fuelConsumed', 0] }
  ]
};

const compareVehicleRows = (a, b, sortBy, sortOrder) => {
  const dir = sortOrder === 'asc' ? 1 : -1;

  if (sortBy === 'registrationNumber') {
    return a.registrationNumber.localeCompare(b.registrationNumber) * dir;
  }

  const getNumericVal = (row) => {
    if (sortBy === 'purchaseCost') {
      return row.fuelPurchases?.purchaseCost ?? null;
    }
    return row[sortBy] ?? null;
  };

  const valA = getNumericVal(a);
  const valB = getNumericVal(b);

  if (valA === null && valB === null) {
    return a.registrationNumber.localeCompare(b.registrationNumber);
  }
  if (valA === null) return 1;
  if (valB === null) return -1;
  if (valA !== valB) return (valA - valB) * dir;
  return a.registrationNumber.localeCompare(b.registrationNumber);
};

/**
 * Aggregate vehicle-wise, fleet-wide, and historical trend fuel efficiency metrics
 * from completed trips, alongside independent fuel purchase metrics.
 *
 * @param {string[]} userPermissions
 * @param {Object} rawQuery
 */
export const getFuelEfficiencyReport = async (userPermissions = [], rawQuery = {}) => {
  const permSet = new Set(Array.isArray(userPermissions) ? userPermissions : []);
  const canReadFuelPurchases =
    permSet.has(PERMISSIONS.FUEL_READ) ||
    permSet.has(PERMISSIONS.FUEL_MANAGE) ||
    permSet.has(PERMISSIONS.FINANCE_READ);

  const query = validateFuelEfficiencyQuery(rawQuery);

  const vehicleMatch = {};
  if (query.vehicleType) vehicleMatch.type = query.vehicleType;
  if (query.vehicleObjectId) vehicleMatch._id = query.vehicleObjectId;

  const matchingVehicles = await Vehicle.find(vehicleMatch)
    .select('registrationNumber model type status')
    .lean();

  if (matchingVehicles.length === 0) {
    return {
      appliedFilters: {
        vehicleType: query.vehicleType,
        vehicleId: query.vehicleId,
        startDate: query.startDate,
        endDate: query.endDate,
        trendGranularity: query.trendGranularity,
        timezone: query.timeZone,
        sortBy: query.sortBy,
        sortOrder: query.sortOrder
      },
      dateSemantics: {
        trips: 'Filtered by Trip.completedAt when startDate/endDate are provided.',
        fuelPurchases:
          'Filtered independently by FuelLog.date when startDate/endDate are provided. Purchased fuel is not used as consumed fuel.'
      },
      summary: {
        totalVehiclesEvaluated: 0,
        vehiclesWithMeasurements: 0,
        completedTrips: 0,
        eligibleTrips: 0,
        excludedTrips: 0,
        totalDistance: 0,
        totalFuelConsumed: 0,
        fleetFuelEfficiency: null,
        unit: 'km/L'
      },
      fuelPurchases: canReadFuelPurchases
        ? {
            purchaseCount: 0,
            totalPurchasedLitres: 0,
            totalPurchaseCost: 0,
            averagePurchaseCost: null,
            unit: 'INR/L'
          }
        : null,
      vehicles: [],
      trend: {
        granularity: query.trendGranularity,
        timezone: query.timeZone,
        unit: 'km/L',
        buckets: []
      },
      pagination: {
        page: query.page,
        limit: query.limit,
        totalRecords: 0,
        totalPages: 0
      },
      generatedAt: new Date().toISOString()
    };
  }

  const vehicleIds = matchingVehicles.map((v) => v._id);

  const tripMatch = {
    status: 'Completed',
    vehicle: { $in: vehicleIds }
  };
  if (query.rangeStartUtc && query.rangeEndUtc) {
    tripMatch.completedAt = { $gte: query.rangeStartUtc, $lte: query.rangeEndUtc };
  }

  const trendDateFormat = query.trendGranularity === 'day' ? '%Y-%m-%d' : '%Y-%m';

  const tripPipeline = [
    { $match: tripMatch },
    {
      $addFields: {
        derivedDistance: BUILD_DERIVED_DISTANCE_EXPR
      }
    },
    {
      $addFields: {
        isEligible: BUILD_IS_ELIGIBLE_EXPR
      }
    },
    {
      $facet: {
        byVehicle: [
          {
            $group: {
              _id: '$vehicle',
              completedTrips: { $sum: 1 },
              eligibleTrips: { $sum: { $cond: ['$isEligible', 1, 0] } },
              excludedTrips: { $sum: { $cond: ['$isEligible', 0, 1] } },
              totalDistance: {
                $sum: { $cond: ['$isEligible', '$derivedDistance', 0] }
              },
              totalFuelConsumed: {
                $sum: { $cond: ['$isEligible', '$fuelConsumed', 0] }
              }
            }
          }
        ],
        trend: [
          { $match: { completedAt: { $ne: null } } },
          {
            $group: {
              _id: {
                $dateToString: {
                  format: trendDateFormat,
                  date: '$completedAt',
                  timezone: query.timeZone
                }
              },
              completedTrips: { $sum: 1 },
              eligibleTrips: { $sum: { $cond: ['$isEligible', 1, 0] } },
              excludedTrips: { $sum: { $cond: ['$isEligible', 0, 1] } },
              totalDistance: {
                $sum: { $cond: ['$isEligible', '$derivedDistance', 0] }
              },
              totalFuelConsumed: {
                $sum: { $cond: ['$isEligible', '$fuelConsumed', 0] }
              }
            }
          },
          { $sort: { _id: 1 } }
        ]
      }
    }
  ];

  const fuelMatch = { vehicle: { $in: vehicleIds } };
  if (query.rangeStartUtc && query.rangeEndUtc) {
    fuelMatch.date = { $gte: query.rangeStartUtc, $lte: query.rangeEndUtc };
  }

  const [tripFacetResult, fuelRows] = await Promise.all([
    Trip.aggregate(tripPipeline),
    canReadFuelPurchases
      ? FuelLog.aggregate([
          { $match: fuelMatch },
          {
            $group: {
              _id: '$vehicle',
              purchaseCount: { $sum: 1 },
              purchasedLitres: { $sum: '$liters' },
              purchaseCost: { $sum: '$cost' }
            }
          }
        ])
      : Promise.resolve([])
  ]);

  const tripByVehicleMap = new Map();
  for (const row of tripFacetResult?.[0]?.byVehicle || []) {
    tripByVehicleMap.set(String(row._id), row);
  }

  const fuelByVehicleMap = new Map();
  for (const row of fuelRows || []) {
    fuelByVehicleMap.set(String(row._id), row);
  }

  let fleetCompletedTrips = 0;
  let fleetEligibleTrips = 0;
  let fleetExcludedTrips = 0;
  let fleetTotalDistance = 0;
  let fleetTotalFuelConsumed = 0;
  let vehiclesWithMeasurements = 0;

  let fleetPurchaseCount = 0;
  let fleetPurchasedLitres = 0;
  let fleetPurchaseCost = 0;

  const allVehicleRows = matchingVehicles.map((vehicle) => {
    const vid = String(vehicle._id);
    const t = tripByVehicleMap.get(vid);
    const f = fuelByVehicleMap.get(vid);

    const completedTrips = t?.completedTrips || 0;
    const eligibleTrips = t?.eligibleTrips || 0;
    const excludedTrips = t?.excludedTrips || 0;
    const rawDistance = t?.totalDistance || 0;
    const rawFuelConsumed = t?.totalFuelConsumed || 0;

    fleetCompletedTrips += completedTrips;
    fleetEligibleTrips += eligibleTrips;
    fleetExcludedTrips += excludedTrips;
    fleetTotalDistance += rawDistance;
    fleetTotalFuelConsumed += rawFuelConsumed;

    const hasMeasurements = eligibleTrips > 0 && rawFuelConsumed > 0;
    if (hasMeasurements) {
      vehiclesWithMeasurements += 1;
    }

    const fuelEfficiency = hasMeasurements ? roundTo(rawDistance / rawFuelConsumed, 2) : null;

    let fuelPurchases = null;
    if (canReadFuelPurchases) {
      const pCount = f?.purchaseCount || 0;
      const pLitres = f?.purchasedLitres || 0;
      const pCost = f?.purchaseCost || 0;
      fleetPurchaseCount += pCount;
      fleetPurchasedLitres += pLitres;
      fleetPurchaseCost += pCost;

      fuelPurchases = {
        purchaseCount: pCount,
        purchasedLitres: roundTo(pLitres, 2) ?? 0,
        purchaseCost: roundTo(pCost, 2) ?? 0,
        averagePurchaseCost: pLitres > 0 ? roundTo(pCost / pLitres, 2) : null
      };
    }

    return {
      vehicleId: vid,
      registrationNumber: vehicle.registrationNumber,
      model: vehicle.model,
      type: vehicle.type,
      status: vehicle.status,
      completedTrips,
      eligibleTrips,
      excludedTrips,
      totalDistance: roundTo(rawDistance, 2) ?? 0,
      totalFuelConsumed: roundTo(rawFuelConsumed, 2) ?? 0,
      fuelEfficiency,
      unit: 'km/L',
      ...(canReadFuelPurchases ? { fuelPurchases } : {})
    };
  });

  allVehicleRows.sort((a, b) => compareVehicleRows(a, b, query.sortBy, query.sortOrder));

  const totalRecords = allVehicleRows.length;
  const totalPages = Math.ceil(totalRecords / query.limit);
  const offset = (query.page - 1) * query.limit;
  const paginatedVehicles = allVehicleRows.slice(offset, offset + query.limit);

  const fleetFuelEfficiency =
    fleetEligibleTrips > 0 && fleetTotalFuelConsumed > 0
      ? roundTo(fleetTotalDistance / fleetTotalFuelConsumed, 2)
      : null;

  const trendBuckets = (tripFacetResult?.[0]?.trend || []).map((b) => {
    const dist = b.totalDistance || 0;
    const fuel = b.totalFuelConsumed || 0;
    const eligible = b.eligibleTrips || 0;
    return {
      period: b._id,
      completedTrips: b.completedTrips || 0,
      eligibleTrips: eligible,
      excludedTrips: b.excludedTrips || 0,
      totalDistance: roundTo(dist, 2) ?? 0,
      totalFuelConsumed: roundTo(fuel, 2) ?? 0,
      fuelEfficiency: eligible > 0 && fuel > 0 ? roundTo(dist / fuel, 2) : null
    };
  });

  return {
    appliedFilters: {
      vehicleType: query.vehicleType,
      vehicleId: query.vehicleId,
      startDate: query.startDate,
      endDate: query.endDate,
      trendGranularity: query.trendGranularity,
      timezone: query.timeZone,
      sortBy: query.sortBy,
      sortOrder: query.sortOrder
    },
    dateSemantics: {
      trips: 'Filtered by Trip.completedAt when startDate/endDate are provided.',
      fuelPurchases:
        'Filtered independently by FuelLog.date when startDate/endDate are provided. Purchased fuel is not used as consumed fuel.'
    },
    summary: {
      totalVehiclesEvaluated: totalRecords,
      vehiclesWithMeasurements,
      completedTrips: fleetCompletedTrips,
      eligibleTrips: fleetEligibleTrips,
      excludedTrips: fleetExcludedTrips,
      totalDistance: roundTo(fleetTotalDistance, 2) ?? 0,
      totalFuelConsumed: roundTo(fleetTotalFuelConsumed, 2) ?? 0,
      fleetFuelEfficiency,
      unit: 'km/L'
    },
    fuelPurchases: canReadFuelPurchases
      ? {
          purchaseCount: fleetPurchaseCount,
          totalPurchasedLitres: roundTo(fleetPurchasedLitres, 2) ?? 0,
          totalPurchaseCost: roundTo(fleetPurchaseCost, 2) ?? 0,
          averagePurchaseCost:
            fleetPurchasedLitres > 0
              ? roundTo(fleetPurchaseCost / fleetPurchasedLitres, 2)
              : null,
          unit: 'INR/L'
        }
      : null,
    vehicles: paginatedVehicles,
    trend: {
      granularity: query.trendGranularity,
      timezone: query.timeZone,
      unit: 'km/L',
      buckets: trendBuckets
    },
    pagination: {
      page: query.page,
      limit: query.limit,
      totalRecords,
      totalPages
    },
    generatedAt: new Date().toISOString()
  };
};

const OTHER_EXPENSE_CATEGORIES = ['Toll', 'Insurance', 'Permit', 'Parking', 'Fine', 'Other'];
const ALL_EXPENSE_CATEGORIES = [
  'Fuel',
  'Maintenance',
  'Toll',
  'Insurance',
  'Permit',
  'Parking',
  'Fine',
  'Other'
];

const FINANCIAL_SORT_FIELDS = new Set([
  'totalOperatingCost',
  'fuelPurchaseCost',
  'maintenanceExpenseCost',
  'otherOperationalExpenseCost',
  'costPerKilometre',
  'actualMeasuredDistance',
  'actualRevenue',
  'roi',
  'operatingSurplus',
  'acquisitionCost',
  'registrationNumber'
]);

const toPaise = (amount) => {
  if (!Number.isFinite(amount)) return 0;
  return Math.round(amount * 100);
};

const fromPaise = (paise) => Math.round(paise) / 100;

const parseFinancialReportQuery = (rawQuery = {}, defaultSortBy = 'totalOperatingCost') => {
  const base = validateFuelEfficiencyQuery({
    ...rawQuery,
    sortBy: 'fuelEfficiency'
  });

  const sortBy =
    rawQuery.sortBy !== undefined &&
    rawQuery.sortBy !== null &&
    String(rawQuery.sortBy).trim() !== ''
      ? String(rawQuery.sortBy).trim()
      : defaultSortBy;

  if (!FINANCIAL_SORT_FIELDS.has(sortBy)) {
    throw new AppError(
      `Invalid sortBy '${sortBy}'. Supported fields: ${Array.from(FINANCIAL_SORT_FIELDS).join(', ')}.`,
      400,
      'VALIDATION_ERROR'
    );
  }

  let granularity = base.trendGranularity;
  if (
    rawQuery.granularity !== undefined &&
    rawQuery.granularity !== null &&
    String(rawQuery.granularity).trim() !== ''
  ) {
    const g = String(rawQuery.granularity).trim().toLowerCase();
    if (g !== 'auto' && g !== 'day' && g !== 'month') {
      throw new AppError(
        "granularity must be one of: 'auto', 'day', 'month'.",
        400,
        'VALIDATION_ERROR'
      );
    }
    if (g !== 'auto') {
      granularity = g;
    }
  }

  return {
    ...base,
    sortBy,
    trendGranularity: granularity
  };
};

const evaluateFinancialReconciliation = async (vehicleIds, dateFilter) => {
  const maintMatch = {
    vehicle: { $in: vehicleIds },
    status: { $in: ['Completed', 'Cancelled'] },
    cost: { $gt: 0 }
  };
  if (dateFilter) {
    maintMatch.$or = [
      { completionDate: dateFilter },
      { completionDate: null, cancelledAt: dateFilter },
      { completionDate: null, cancelledAt: null, startDate: dateFilter }
    ];
  }

  const expenseBaseMatch = {
    vehicle: { $in: vehicleIds },
    ...(dateFilter ? { date: dateFilter } : {})
  };

  const [eligibleMaintLogs, linkedExpenses, ambiguousMaintCount, legacyFuelCount] =
    await Promise.all([
      MaintenanceLog.find(maintMatch).select('_id cost vehicle').lean(),
      Expense.find({
        vehicle: { $in: vehicleIds },
        sourceType: 'Maintenance',
        sourceId: { $ne: null }
      })
        .select('_id sourceId amount')
        .lean(),
      Expense.countDocuments({
        ...expenseBaseMatch,
        category: 'Maintenance',
        $or: [{ sourceType: { $ne: 'Maintenance' } }, { sourceId: null }]
      }),
      Expense.countDocuments({
        ...expenseBaseMatch,
        category: 'Fuel'
      })
    ]);

  const linkedBySourceId = new Map();
  let duplicateMaintenanceSourceRefs = 0;

  for (const exp of linkedExpenses) {
    const key = String(exp.sourceId);
    const list = linkedBySourceId.get(key) || [];
    list.push(exp);
    linkedBySourceId.set(key, list);
  }

  for (const list of linkedBySourceId.values()) {
    if (list.length > 1) {
      duplicateMaintenanceSourceRefs += list.length - 1;
    }
  }

  let missingMaintenanceExpenses = 0;
  let inconsistentMaintenanceAmounts = 0;

  for (const log of eligibleMaintLogs) {
    const matches = linkedBySourceId.get(String(log._id));
    if (!matches || matches.length === 0) {
      missingMaintenanceExpenses += 1;
      continue;
    }
    const primary = matches[0];
    if (Math.abs(toPaise(primary.amount) - toPaise(log.cost)) > 1) {
      inconsistentMaintenanceAmounts += 1;
    }
  }

  const warnings = [];
  if (missingMaintenanceExpenses > 0) {
    warnings.push(
      `${missingMaintenanceExpenses} finalized MaintenanceLog(s) with cost > 0 lack a synchronized Maintenance Expense record.`
    );
  }
  if (duplicateMaintenanceSourceRefs > 0) {
    warnings.push(
      `${duplicateMaintenanceSourceRefs} duplicate Maintenance Expense source reference(s) detected.`
    );
  }
  if (ambiguousMaintCount > 0) {
    warnings.push(
      `${ambiguousMaintCount} legacy/unlinked Maintenance Expense record(s) without Maintenance source metadata were excluded from verified maintenance totals to avoid double counting.`
    );
  }
  if (legacyFuelCount > 0) {
    warnings.push(
      `${legacyFuelCount} legacy Fuel Expense record(s) were excluded from operating cost totals because FuelLog is the authoritative fuel expenditure source.`
    );
  }
  if (inconsistentMaintenanceAmounts > 0) {
    warnings.push(
      `${inconsistentMaintenanceAmounts} Maintenance Expense record(s) have amounts differing from their linked MaintenanceLog cost.`
    );
  }

  const isComplete =
    missingMaintenanceExpenses === 0 &&
    duplicateMaintenanceSourceRefs === 0 &&
    ambiguousMaintCount === 0 &&
    legacyFuelCount === 0 &&
    inconsistentMaintenanceAmounts === 0;

  return {
    status: isComplete ? 'COMPLETE' : 'REQUIRES_RECONCILIATION',
    isComplete,
    checks: {
      missingMaintenanceExpenses,
      duplicateMaintenanceSourceRefs,
      ambiguousLegacyMaintenanceExpenses: ambiguousMaintCount,
      legacyFuelExpenses: legacyFuelCount,
      inconsistentMaintenanceAmounts
    },
    warnings
  };
};

const compareFinancialRows = (a, b, sortBy, sortOrder) => {
  const dir = sortOrder === 'asc' ? 1 : -1;
  if (sortBy === 'registrationNumber') {
    return a.registrationNumber.localeCompare(b.registrationNumber) * dir;
  }
  const getVal = (row) => {
    if (sortBy === 'roi') return row.roi?.percentage ?? null;
    return row[sortBy] ?? null;
  };
  const valA = getVal(a);
  const valB = getVal(b);
  if (valA === null && valB === null) {
    return a.registrationNumber.localeCompare(b.registrationNumber);
  }
  if (valA === null) return 1;
  if (valB === null) return -1;
  if (valA !== valB) return (valA - valB) * dir;
  return a.registrationNumber.localeCompare(b.registrationNumber);
};

const buildFinancialAnalyticsDataset = async (userPermissions = [], rawQuery = {}, defaultSortBy) => {
  const permSet = new Set(Array.isArray(userPermissions) ? userPermissions : []);
  const canReadFinance =
    permSet.has(PERMISSIONS.FINANCE_READ) || permSet.has(PERMISSIONS.EXPENSES_READ);

  if (!canReadFinance && !permSet.has(PERMISSIONS.FUEL_READ)) {
    throw new AppError(
      'Forbidden: financial and operational expenditure permissions are required for this report.',
      403,
      'FORBIDDEN'
    );
  }

  const canReadValuationAndRoi = permSet.has(PERMISSIONS.FINANCE_READ);
  const query = parseFinancialReportQuery(rawQuery, defaultSortBy);

  const vehicleMatch = {};
  if (query.vehicleType) vehicleMatch.type = query.vehicleType;
  if (query.vehicleObjectId) vehicleMatch._id = query.vehicleObjectId;

  const matchingVehicles = await Vehicle.find(vehicleMatch)
    .select('registrationNumber model type status acquisitionCost')
    .lean();

  const dateFilter =
    query.rangeStartUtc && query.rangeEndUtc
      ? { $gte: query.rangeStartUtc, $lte: query.rangeEndUtc }
      : null;

  const periodLabel =
    query.startDate && query.endDate
      ? `${query.startDate} to ${query.endDate}`
      : 'All Recorded History';

  if (matchingVehicles.length === 0) {
    return {
      query,
      periodLabel,
      canReadValuationAndRoi,
      empty: true,
      reconciliation: {
        status: 'COMPLETE',
        isComplete: true,
        checks: {
          missingMaintenanceExpenses: 0,
          duplicateMaintenanceSourceRefs: 0,
          ambiguousLegacyMaintenanceExpenses: 0,
          legacyFuelExpenses: 0,
          inconsistentMaintenanceAmounts: 0
        },
        warnings: []
      },
      vehicleRows: [],
      categoryBreakdown: ALL_EXPENSE_CATEGORIES.map((category) => ({
        category,
        amount: 0,
        recordCount: 0,
        source:
          category === 'Fuel'
            ? 'FuelLog'
            : category === 'Maintenance'
              ? 'Expense (sourceType=Maintenance)'
              : 'Expense'
      })),
      trendBuckets: [],
      summary: {
        totalVehiclesEvaluated: 0,
        fuelPurchaseCost: 0,
        maintenanceExpenseCost: 0,
        otherOperationalExpenseCost: 0,
        totalOperatingCost: 0,
        totalMeasuredDistance: 0,
        costPerKilometre: null,
        totalRevenue: null,
        totalAcquisitionCost: canReadValuationAndRoi ? 0 : null,
        includedRecordCounts: {
          fuelLogs: 0,
          maintenanceExpenses: 0,
          otherExpenses: 0,
          completedTrips: 0,
          tripsWithRevenue: 0
        }
      },
      fleetRoi: {
        calculable: false,
        percentage: null,
        numerator: null,
        denominator: null,
        includedVehicles: 0,
        excludedVehicles: 0,
        completenessStatus: 'NO_DATA',
        periodLabel,
        unavailableReason: 'No vehicles match the selected filters.',
        formula: '((Revenue - Fuel Cost - Maintenance Cost) / Acquisition Cost) × 100',
        scopeNote:
          'Project-defined ROI excludes other operational costs (tolls, insurance, permits, parking, fines, other) and is not a comprehensive accounting return metric.'
      }
    };
  }

  const vehicleIds = matchingVehicles.map((v) => v._id);
  const trendFormat = query.trendGranularity === 'day' ? '%Y-%m-%d' : '%Y-%m';

  const fuelMatch = { vehicle: { $in: vehicleIds }, ...(dateFilter ? { date: dateFilter } : {}) };
  const verifiedExpenseMatch = {
    vehicle: { $in: vehicleIds },
    ...(dateFilter ? { date: dateFilter } : {}),
    $or: [
      { sourceType: 'Maintenance', sourceId: { $ne: null }, category: 'Maintenance' },
      { category: { $in: OTHER_EXPENSE_CATEGORIES } }
    ]
  };
  const tripMatch = {
    vehicle: { $in: vehicleIds },
    status: 'Completed',
    ...(dateFilter ? { completedAt: dateFilter } : {})
  };

  const [fuelAgg, expenseAgg, tripAgg, reconciliation] = await Promise.all([
    FuelLog.aggregate([
      { $match: fuelMatch },
      {
        $facet: {
          byVehicle: [
            {
              $group: {
                _id: '$vehicle',
                fuelCost: { $sum: '$cost' },
                fuelLitres: { $sum: '$liters' },
                recordCount: { $sum: 1 }
              }
            }
          ],
          trend: [
            {
              $group: {
                _id: {
                  $dateToString: {
                    format: trendFormat,
                    date: '$date',
                    timezone: query.timeZone
                  }
                },
                fuelExpenditure: { $sum: '$cost' }
              }
            }
          ]
        }
      }
    ]),
    Expense.aggregate([
      { $match: verifiedExpenseMatch },
      {
        $facet: {
          byVehicle: [
            {
              $group: {
                _id: '$vehicle',
                maintenanceCost: {
                  $sum: {
                    $cond: [{ $eq: ['$category', 'Maintenance'] }, '$amount', 0]
                  }
                },
                maintenanceCount: {
                  $sum: {
                    $cond: [{ $eq: ['$category', 'Maintenance'] }, 1, 0]
                  }
                },
                otherCost: {
                  $sum: {
                    $cond: [{ $in: ['$category', OTHER_EXPENSE_CATEGORIES] }, '$amount', 0]
                  }
                },
                otherCount: {
                  $sum: {
                    $cond: [{ $in: ['$category', OTHER_EXPENSE_CATEGORIES] }, 1, 0]
                  }
                },
                tollCost: { $sum: { $cond: [{ $eq: ['$category', 'Toll'] }, '$amount', 0] } },
                insuranceCost: { $sum: { $cond: [{ $eq: ['$category', 'Insurance'] }, '$amount', 0] } },
                permitCost: { $sum: { $cond: [{ $eq: ['$category', 'Permit'] }, '$amount', 0] } },
                parkingCost: { $sum: { $cond: [{ $eq: ['$category', 'Parking'] }, '$amount', 0] } },
                fineCost: { $sum: { $cond: [{ $eq: ['$category', 'Fine'] }, '$amount', 0] } },
                otherMiscCost: { $sum: { $cond: [{ $eq: ['$category', 'Other'] }, '$amount', 0] } }
              }
            }
          ],
          byCategory: [
            {
              $group: {
                _id: '$category',
                amount: { $sum: '$amount' },
                recordCount: { $sum: 1 }
              }
            }
          ],
          trend: [
            {
              $group: {
                _id: {
                  $dateToString: {
                    format: trendFormat,
                    date: '$date',
                    timezone: query.timeZone
                  }
                },
                maintenanceExpenditure: {
                  $sum: {
                    $cond: [{ $eq: ['$category', 'Maintenance'] }, '$amount', 0]
                  }
                },
                otherExpenditure: {
                  $sum: {
                    $cond: [{ $in: ['$category', OTHER_EXPENSE_CATEGORIES] }, '$amount', 0]
                  }
                }
              }
            }
          ]
        }
      }
    ]),
    Trip.aggregate([
      { $match: tripMatch },
      {
        $addFields: {
          derivedDistance: BUILD_DERIVED_DISTANCE_EXPR,
          hasRevenue: {
            $and: [{ $isNumber: '$actualRevenue' }, { $gte: ['$actualRevenue', 0] }]
          }
        }
      },
      {
        $facet: {
          byVehicle: [
            {
              $group: {
                _id: '$vehicle',
                completedTrips: { $sum: 1 },
                measuredDistance: {
                  $sum: {
                    $cond: [
                      {
                        $and: [
                          { $ne: ['$derivedDistance', null] },
                          { $gte: ['$derivedDistance', 0] }
                        ]
                      },
                      '$derivedDistance',
                      0
                    ]
                  }
                },
                tripsWithRevenue: { $sum: { $cond: ['$hasRevenue', 1, 0] } },
                totalRevenue: {
                  $sum: { $cond: ['$hasRevenue', '$actualRevenue', 0] }
                }
              }
            }
          ],
          trend: [
            { $match: { completedAt: { $ne: null } } },
            {
              $group: {
                _id: {
                  $dateToString: {
                    format: trendFormat,
                    date: '$completedAt',
                    timezone: query.timeZone
                  }
                },
                completedTrips: { $sum: 1 },
                tripsWithRevenue: { $sum: { $cond: ['$hasRevenue', 1, 0] } },
                revenue: {
                  $sum: { $cond: ['$hasRevenue', '$actualRevenue', 0] }
                }
              }
            }
          ]
        }
      }
    ]),
    evaluateFinancialReconciliation(vehicleIds, dateFilter)
  ]);

  const fuelMap = new Map(
    (fuelAgg?.[0]?.byVehicle || []).map((r) => [String(r._id), r])
  );
  const expMap = new Map(
    (expenseAgg?.[0]?.byVehicle || []).map((r) => [String(r._id), r])
  );
  const tripMap = new Map(
    (tripAgg?.[0]?.byVehicle || []).map((r) => [String(r._id), r])
  );

  let fleetFuelPaise = 0;
  let fleetMaintPaise = 0;
  let fleetOtherPaise = 0;
  let fleetDistance = 0;
  let fleetFuelLogCount = 0;
  let fleetMaintExpCount = 0;
  let fleetOtherExpCount = 0;
  let fleetCompletedTrips = 0;
  let fleetTripsWithRevenue = 0;
  let fleetAcquisitionPaise = 0;

  let roiEligibleCount = 0;
  let roiExcludedCount = 0;
  let roiRevenuePaise = 0;
  let roiFuelPaise = 0;
  let roiMaintPaise = 0;
  let roiAcqPaise = 0;

  let fleetRevenueSumPaise = 0;

  const vehicleRows = matchingVehicles.map((v) => {
    const vid = String(v._id);
    const f = fuelMap.get(vid);
    const e = expMap.get(vid);
    const t = tripMap.get(vid);

    const fuelPaise = toPaise(f?.fuelCost || 0);
    const maintPaise = toPaise(e?.maintenanceCost || 0);
    const otherPaise = toPaise(e?.otherCost || 0);
    const totalOpPaise = fuelPaise + maintPaise + otherPaise;

    const acqCost = Number.isFinite(v.acquisitionCost) ? v.acquisitionCost : 0;
    const acqPaise = toPaise(acqCost);
    const measuredDist = roundTo(t?.measuredDistance || 0, 2) ?? 0;

    const completedTrips = t?.completedTrips || 0;
    const tripsWithRevenue = t?.tripsWithRevenue || 0;
    const revenueCompleteForScope =
      completedTrips > 0 && tripsWithRevenue === completedTrips;
    const vehicleRevenuePaise = toPaise(t?.totalRevenue || 0);

    fleetFuelPaise += fuelPaise;
    fleetMaintPaise += maintPaise;
    fleetOtherPaise += otherPaise;
    fleetDistance += measuredDist;
    fleetFuelLogCount += f?.recordCount || 0;
    fleetMaintExpCount += e?.maintenanceCount || 0;
    fleetOtherExpCount += e?.otherCount || 0;
    fleetCompletedTrips += completedTrips;
    fleetTripsWithRevenue += tripsWithRevenue;
    fleetAcquisitionPaise += acqPaise;
    if (tripsWithRevenue > 0) {
      fleetRevenueSumPaise += vehicleRevenuePaise;
    }

    const fuelPurchaseCost = fromPaise(fuelPaise);
    const maintenanceExpenseCost = fromPaise(maintPaise);
    const otherOperationalExpenseCost = fromPaise(otherPaise);
    const totalOperatingCost = fromPaise(totalOpPaise);
    const costPerKilometre =
      measuredDist > 0 ? roundTo(totalOperatingCost / measuredDist, 2) : null;

    const actualRevenue = canReadValuationAndRoi
      ? revenueCompleteForScope
        ? fromPaise(vehicleRevenuePaise)
        : null
      : null;

    let roiUnavailableReason = null;
    if (!canReadValuationAndRoi) {
      roiUnavailableReason = 'Financial permission required to view vehicle ROI.';
    } else if (acqPaise <= 0) {
      roiUnavailableReason = 'Vehicle acquisitionCost must be greater than zero.';
    } else if (completedTrips === 0) {
      roiUnavailableReason = 'No completed trips recorded in selected scope.';
    } else if (!revenueCompleteForScope) {
      roiUnavailableReason = `Missing actualRevenue on ${completedTrips - tripsWithRevenue} of ${completedTrips} completed trip(s).`;
    } else if (!reconciliation.isComplete) {
      roiUnavailableReason = 'Financial reconciliation required before ROI can be certified.';
    }

    const roiCalculable = Boolean(canReadValuationAndRoi && !roiUnavailableReason);
    let roiPayload = null;
    let operatingSurplus = null;
    let operatingMargin = null;

    if (canReadValuationAndRoi) {
      if (roiCalculable) {
        roiEligibleCount += 1;
        roiRevenuePaise += vehicleRevenuePaise;
        roiFuelPaise += fuelPaise;
        roiMaintPaise += maintPaise;
        roiAcqPaise += acqPaise;

        const numeratorPaise = vehicleRevenuePaise - fuelPaise - maintPaise;
        const numerator = fromPaise(numeratorPaise);
        const denominator = fromPaise(acqPaise);
        roiPayload = {
          calculable: true,
          percentage: roundTo((numerator / denominator) * 100, 2),
          numerator,
          denominator,
          periodLabel,
          unavailableReason: null
        };
      } else {
        roiExcludedCount += 1;
        roiPayload = {
          calculable: false,
          percentage: null,
          numerator: null,
          denominator: acqPaise > 0 ? fromPaise(acqPaise) : null,
          periodLabel,
          unavailableReason: roiUnavailableReason
        };
      }

      if (revenueCompleteForScope) {
        operatingSurplus = fromPaise(vehicleRevenuePaise - totalOpPaise);
        operatingMargin =
          vehicleRevenuePaise > 0
            ? roundTo((operatingSurplus / fromPaise(vehicleRevenuePaise)) * 100, 2)
            : null;
      }
    }

    return {
      vehicleId: vid,
      registrationNumber: v.registrationNumber,
      model: v.model,
      type: v.type,
      status: v.status,
      ...(canReadValuationAndRoi ? { acquisitionCost: fromPaise(acqPaise) } : {}),
      fuelPurchaseCost,
      maintenanceExpenseCost,
      otherOperationalExpenseCost,
      totalOperatingCost,
      categoryCosts: {
        Toll: fromPaise(toPaise(e?.tollCost || 0)),
        Insurance: fromPaise(toPaise(e?.insuranceCost || 0)),
        Permit: fromPaise(toPaise(e?.permitCost || 0)),
        Parking: fromPaise(toPaise(e?.parkingCost || 0)),
        Fine: fromPaise(toPaise(e?.fineCost || 0)),
        Other: fromPaise(toPaise(e?.otherMiscCost || 0))
      },
      actualMeasuredDistance: measuredDist,
      costPerKilometre,
      completedTrips,
      tripsWithRevenue,
      ...(canReadValuationAndRoi
        ? {
            actualRevenue,
            roi: roiPayload,
            operatingSurplus,
            operatingMargin
          }
        : {})
    };
  });

  vehicleRows.sort((a, b) => compareFinancialRows(a, b, query.sortBy, query.sortOrder));

  const categoryMap = new Map(
    (expenseAgg?.[0]?.byCategory || []).map((c) => [c._id, c])
  );
  const categoryBreakdown = ALL_EXPENSE_CATEGORIES.map((category) => {
    if (category === 'Fuel') {
      return {
        category,
        amount: fromPaise(fleetFuelPaise),
        recordCount: fleetFuelLogCount,
        source: 'FuelLog'
      };
    }
    const row = categoryMap.get(category);
    return {
      category,
      amount: fromPaise(toPaise(row?.amount || 0)),
      recordCount: row?.recordCount || 0,
      source: category === 'Maintenance' ? 'Expense (sourceType=Maintenance)' : 'Expense'
    };
  });

  // Merge trend periods across FuelLog, Expense, and Trip revenue
  const trendMap = new Map();
  const ensurePeriod = (period) => {
    if (!trendMap.has(period)) {
      trendMap.set(period, {
        period,
        fuelPaise: 0,
        maintPaise: 0,
        otherPaise: 0,
        completedTrips: 0,
        tripsWithRevenue: 0,
        revenuePaise: 0
      });
    }
    return trendMap.get(period);
  };

  for (const r of fuelAgg?.[0]?.trend || []) {
    if (!r._id) continue;
    ensurePeriod(r._id).fuelPaise += toPaise(r.fuelExpenditure || 0);
  }
  for (const r of expenseAgg?.[0]?.trend || []) {
    if (!r._id) continue;
    const item = ensurePeriod(r._id);
    item.maintPaise += toPaise(r.maintenanceExpenditure || 0);
    item.otherPaise += toPaise(r.otherExpenditure || 0);
  }
  for (const r of tripAgg?.[0]?.trend || []) {
    if (!r._id) continue;
    const item = ensurePeriod(r._id);
    item.completedTrips += r.completedTrips || 0;
    item.tripsWithRevenue += r.tripsWithRevenue || 0;
    item.revenuePaise += toPaise(r.revenue || 0);
  }

  const trendBuckets = Array.from(trendMap.values())
    .sort((a, b) => a.period.localeCompare(b.period))
    .map((b) => {
      const fuelExpenditure = fromPaise(b.fuelPaise);
      const maintenanceExpenditure = fromPaise(b.maintPaise);
      const otherExpenditure = fromPaise(b.otherPaise);
      const hasCompleteRevenue =
        canReadValuationAndRoi && b.completedTrips > 0 && b.tripsWithRevenue === b.completedTrips;

      return {
        period: b.period,
        fuelExpenditure,
        maintenanceExpenditure,
        otherExpenditure,
        totalOperatingCost: fromPaise(b.fuelPaise + b.maintPaise + b.otherPaise),
        ...(canReadValuationAndRoi
          ? {
              revenue: hasCompleteRevenue ? fromPaise(b.revenuePaise) : null,
              revenueCoverageComplete: hasCompleteRevenue
            }
          : {})
      };
    });

  const fleetFuelCost = fromPaise(fleetFuelPaise);
  const fleetMaintCost = fromPaise(fleetMaintPaise);
  const fleetOtherCost = fromPaise(fleetOtherPaise);
  const fleetTotalOpCost = fromPaise(fleetFuelPaise + fleetMaintPaise + fleetOtherPaise);
  const roundedFleetDist = roundTo(fleetDistance, 2) ?? 0;

  let fleetRoi = null;
  if (canReadValuationAndRoi) {
    const allVehiclesEligible = roiEligibleCount > 0 && roiExcludedCount === 0;
    if (allVehiclesEligible && roiAcqPaise > 0) {
      const num = fromPaise(roiRevenuePaise - roiFuelPaise - roiMaintPaise);
      const den = fromPaise(roiAcqPaise);
      fleetRoi = {
        calculable: true,
        percentage: roundTo((num / den) * 100, 2),
        numerator: num,
        denominator: den,
        includedVehicles: roiEligibleCount,
        excludedVehicles: roiExcludedCount,
        completenessStatus: 'COMPLETE',
        periodLabel,
        unavailableReason: null,
        formula: '((Revenue - Fuel Cost - Maintenance Cost) / Acquisition Cost) × 100',
        scopeNote:
          'Project-defined ROI excludes other operational costs and is not a comprehensive accounting return metric.'
      };
    } else {
      fleetRoi = {
        calculable: false,
        percentage: null,
        numerator: null,
        denominator: roiAcqPaise > 0 ? fromPaise(roiAcqPaise) : null,
        includedVehicles: roiEligibleCount,
        excludedVehicles: roiExcludedCount,
        completenessStatus: roiEligibleCount === 0 ? 'INSUFFICIENT_DATA' : 'PARTIAL',
        periodLabel,
        unavailableReason:
          roiEligibleCount === 0
            ? 'No vehicles satisfy acquisition cost, complete revenue coverage, and reconciliation requirements.'
            : `${roiExcludedCount} of ${matchingVehicles.length} vehicle(s) lack complete financial/revenue data; fleet-wide ROI is withheld rather than silently excluding incomplete vehicles.`,
        formula: '((Revenue - Fuel Cost - Maintenance Cost) / Acquisition Cost) × 100',
        scopeNote:
          'Project-defined ROI excludes other operational costs and is not a comprehensive accounting return metric.'
      };
    }
  }

  const fleetRevenueComplete =
    canReadValuationAndRoi &&
    fleetCompletedTrips > 0 &&
    fleetTripsWithRevenue === fleetCompletedTrips;

  return {
    query,
    periodLabel,
    canReadValuationAndRoi,
    empty: false,
    reconciliation,
    vehicleRows,
    categoryBreakdown,
    trendBuckets,
    summary: {
      totalVehiclesEvaluated: matchingVehicles.length,
      fuelPurchaseCost: fleetFuelCost,
      maintenanceExpenseCost: fleetMaintCost,
      otherOperationalExpenseCost: fleetOtherCost,
      totalOperatingCost: fleetTotalOpCost,
      totalMeasuredDistance: roundedFleetDist,
      costPerKilometre:
        roundedFleetDist > 0 ? roundTo(fleetTotalOpCost / roundedFleetDist, 2) : null,
      totalRevenue: fleetRevenueComplete ? fromPaise(fleetRevenueSumPaise) : null,
      totalAcquisitionCost: canReadValuationAndRoi ? fromPaise(fleetAcquisitionPaise) : null,
      includedRecordCounts: {
        fuelLogs: fleetFuelLogCount,
        maintenanceExpenses: fleetMaintExpCount,
        otherExpenses: fleetOtherExpCount,
        completedTrips: fleetCompletedTrips,
        tripsWithRevenue: fleetTripsWithRevenue
      }
    },
    fleetRoi
  };
};

/**
 * GET /api/reports/operating-costs
 */
export const getOperatingCostsReport = async (userPermissions = [], rawQuery = {}) => {
  const dataset = await buildFinancialAnalyticsDataset(
    userPermissions,
    rawQuery,
    'totalOperatingCost'
  );
  const { query } = dataset;
  const totalRecords = dataset.vehicleRows.length;
  const totalPages = Math.ceil(totalRecords / query.limit);
  const offset = (query.page - 1) * query.limit;
  const paginatedVehicles = dataset.vehicleRows.slice(offset, offset + query.limit);

  return {
    appliedFilters: {
      vehicleType: query.vehicleType,
      vehicleId: query.vehicleId,
      startDate: query.startDate,
      endDate: query.endDate,
      granularity: dataset.query.trendGranularity,
      timezone: query.timeZone,
      sortBy: query.sortBy,
      sortOrder: query.sortOrder
    },
    dateSemantics: {
      fuelPurchases: 'Filtered by FuelLog.date (authoritative fuel purchase expenditure).',
      expenses:
        'Filtered by Expense.date (verified Maintenance source expenses + manual Toll/Insurance/Permit/Parking/Fine/Other).',
      trips:
        'Filtered by Trip.completedAt. Period fuel purchases may differ from fuel consumed during that period.'
    },
    summary: {
      ...dataset.summary,
      currency: 'INR',
      costPerKilometreLabel: 'Recorded operating expenditure per measured kilometre',
      costPerKilometreNote:
        'Period-based fuel purchase expenditure may not match fuel physically consumed on trips completed within the same window.'
    },
    categoryBreakdown: dataset.categoryBreakdown,
    reconciliation: dataset.reconciliation,
    vehicles: paginatedVehicles,
    trends: {
      granularity: query.trendGranularity,
      timezone: query.timeZone,
      currency: 'INR',
      buckets: dataset.trendBuckets
    },
    pagination: {
      page: query.page,
      limit: query.limit,
      totalRecords,
      totalPages
    },
    generatedAt: new Date().toISOString()
  };
};

/**
 * GET /api/reports/vehicle-performance
 */
export const getVehiclePerformanceReport = async (userPermissions = [], rawQuery = {}) => {
  const dataset = await buildFinancialAnalyticsDataset(userPermissions, rawQuery, 'roi');
  if (!dataset.canReadValuationAndRoi) {
    throw new AppError(
      'Forbidden: finance:read permission is required for vehicle ROI and profitability analytics.',
      403,
      'FORBIDDEN'
    );
  }

  const { query } = dataset;
  const totalRecords = dataset.vehicleRows.length;
  const totalPages = Math.ceil(totalRecords / query.limit);
  const offset = (query.page - 1) * query.limit;
  const paginatedVehicles = dataset.vehicleRows.slice(offset, offset + query.limit);

  return {
    appliedFilters: {
      vehicleType: query.vehicleType,
      vehicleId: query.vehicleId,
      startDate: query.startDate,
      endDate: query.endDate,
      periodLabel: dataset.periodLabel,
      timezone: query.timeZone,
      sortBy: query.sortBy,
      sortOrder: query.sortOrder
    },
    fleetRoi: dataset.fleetRoi,
    summary: {
      ...dataset.summary,
      currency: 'INR'
    },
    reconciliation: dataset.reconciliation,
    vehicles: paginatedVehicles,
    pagination: {
      page: query.page,
      limit: query.limit,
      totalRecords,
      totalPages
    },
    generatedAt: new Date().toISOString()
  };
};

const VALID_EXPORT_TYPES = new Set([
  'fuel-efficiency',
  'operating-costs',
  'vehicle-performance'
]);
const MAX_EXPORT_ROWS = 5000;
const EXPORT_QUERY_LIMIT = 100;

const fetchAllReportPages = async (fetchFn, userPermissions, baseQuery) => {
  const firstPage = await fetchFn(userPermissions, {
    ...baseQuery,
    page: 1,
    limit: EXPORT_QUERY_LIMIT
  });

  const totalRecords = firstPage?.pagination?.totalRecords ?? firstPage?.vehicles?.length ?? 0;
  if (totalRecords > MAX_EXPORT_ROWS) {
    throw new AppError(
      `Export dataset (${totalRecords} rows) exceeds the maximum export limit of ${MAX_EXPORT_ROWS} rows. Please narrow your vehicle or date range filters.`,
      400,
      'EXPORT_LIMIT_EXCEEDED'
    );
  }

  const allVehicles = [...(firstPage?.vehicles || [])];
  const totalPages = firstPage?.pagination?.totalPages || 1;

  for (let p = 2; p <= totalPages; p += 1) {
    const nextPage = await fetchFn(userPermissions, {
      ...baseQuery,
      page: p,
      limit: EXPORT_QUERY_LIMIT
    });
    if (Array.isArray(nextPage?.vehicles)) {
      allVehicles.push(...nextPage.vehicles);
    }
  }

  return { firstPage, allVehicles };
};

const buildExportFilename = (reportType, appliedFilters, timeZone) => {
  const start = appliedFilters?.startDate;
  const end = appliedFilters?.endDate;
  let periodTag;
  if (start && end) {
    if (start.slice(0, 7) === end.slice(0, 7) && start.endsWith('-01')) {
      periodTag = start.slice(0, 7);
    } else {
      periodTag = `${start}_to_${end}`;
    }
  } else {
    periodTag = `all-history_${formatDateKeyInTimezone(new Date(), timeZone)}`;
  }
  const safeTag = periodTag.replace(/[^a-zA-Z0-9_-]/g, '');
  return `transitops-${reportType}-${safeTag}.csv`;
};

/**
 * Generate a sanitized, formula-injection-safe UTF-8 CSV export for the requested reportType,
 * reusing exact report calculations across the complete filtered dataset.
 */
export const exportReportCsv = async (userPermissions = [], rawQuery = {}) => {
  const reportType = String(rawQuery?.reportType || '').trim();
  if (!VALID_EXPORT_TYPES.has(reportType)) {
    throw new AppError(
      `Unsupported reportType '${reportType || 'empty'}'. Supported types: fuel-efficiency, operating-costs, vehicle-performance.`,
      400,
      'VALIDATION_ERROR'
    );
  }

  const baseFilters = {
    vehicleId: rawQuery?.vehicleId,
    vehicleType: rawQuery?.vehicleType,
    startDate: rawQuery?.startDate,
    endDate: rawQuery?.endDate,
    sortBy: rawQuery?.sortBy,
    sortOrder: rawQuery?.sortOrder
  };

  if (reportType === 'fuel-efficiency') {
    const { firstPage, allVehicles } = await fetchAllReportPages(
      getFuelEfficiencyReport,
      userPermissions,
      baseFilters
    );

    const headers = [
      'Vehicle ID',
      'Registration Number',
      'Vehicle Model',
      'Vehicle Type',
      'Completed Trips',
      'Eligible Trips',
      'Excluded Trips',
      'Actual Measured Distance (km)',
      'Fuel Consumed (L)',
      'Fuel Efficiency (km/L)',
      'Data Availability Status'
    ];

    const rows = allVehicles.map((v) => {
      const available = v.fuelEfficiency !== null && v.fuelEfficiency !== undefined;
      return [
        sanitizeCsvText(v.vehicleId),
        sanitizeCsvText(v.registrationNumber),
        sanitizeCsvText(v.model),
        sanitizeCsvText(v.type),
        formatCsvNumber(v.completedTrips),
        formatCsvNumber(v.eligibleTrips),
        formatCsvNumber(v.excludedTrips),
        formatCsvNumber(v.totalDistance),
        formatCsvNumber(v.totalFuelConsumed),
        formatCsvNumber(v.fuelEfficiency),
        sanitizeCsvText(available ? 'AVAILABLE' : 'UNAVAILABLE')
      ];
    });

    return {
      filename: buildExportFilename(
        reportType,
        firstPage?.appliedFilters,
        firstPage?.appliedFilters?.timezone || getApplicationTimezone()
      ),
      csv: serializeCsv(headers, rows),
      rowCount: rows.length
    };
  }

  if (reportType === 'operating-costs') {
    const { firstPage, allVehicles } = await fetchAllReportPages(
      getOperatingCostsReport,
      userPermissions,
      baseFilters
    );

    const periodLabel =
      firstPage?.appliedFilters?.startDate && firstPage?.appliedFilters?.endDate
        ? `${firstPage.appliedFilters.startDate} to ${firstPage.appliedFilters.endDate}`
        : 'All Recorded History';
    const completenessStatus = firstPage?.reconciliation?.status || 'COMPLETE';

    const headers = [
      'Vehicle ID',
      'Registration Number',
      'Fuel Expenditure',
      'Maintenance Expenditure',
      'Toll Expenditure',
      'Insurance Expenditure',
      'Permit Expenditure',
      'Parking Expenditure',
      'Fine Expenditure',
      'Other Expenditure',
      'Total Operating Expenditure',
      'Currency',
      'Reporting Period',
      'Data Completeness Status'
    ];

    const rows = allVehicles.map((v) => {
      const cats = v.categoryCosts || {};
      return [
        sanitizeCsvText(v.vehicleId),
        sanitizeCsvText(v.registrationNumber),
        formatCsvNumber(v.fuelPurchaseCost),
        formatCsvNumber(v.maintenanceExpenseCost),
        formatCsvNumber(cats.Toll ?? 0),
        formatCsvNumber(cats.Insurance ?? 0),
        formatCsvNumber(cats.Permit ?? 0),
        formatCsvNumber(cats.Parking ?? 0),
        formatCsvNumber(cats.Fine ?? 0),
        formatCsvNumber(cats.Other ?? 0),
        formatCsvNumber(v.totalOperatingCost),
        sanitizeCsvText('INR'),
        sanitizeCsvText(periodLabel),
        sanitizeCsvText(completenessStatus)
      ];
    });

    return {
      filename: buildExportFilename(
        reportType,
        firstPage?.appliedFilters,
        firstPage?.appliedFilters?.timezone || getApplicationTimezone()
      ),
      csv: serializeCsv(headers, rows),
      rowCount: rows.length
    };
  }

  // vehicle-performance: reuse getVehiclePerformanceReport + getFuelEfficiencyReport
  const [{ firstPage, allVehicles }, { allVehicles: fuelVehicles }] = await Promise.all([
    fetchAllReportPages(getVehiclePerformanceReport, userPermissions, baseFilters),
    fetchAllReportPages(getFuelEfficiencyReport, userPermissions, {
      ...baseFilters,
      sortBy: 'fuelEfficiency'
    })
  ]);

  const fuelByVehicle = new Map(fuelVehicles.map((fv) => [fv.vehicleId, fv]));
  const completenessStatus = firstPage?.reconciliation?.status || 'COMPLETE';

  const headers = [
    'Vehicle ID',
    'Registration Number',
    'Vehicle Model',
    'Vehicle Type',
    'Acquisition Cost',
    'Actual Measured Distance (km)',
    'Fuel Consumed (L)',
    'Fuel Efficiency (km/L)',
    'Fuel Expenditure',
    'Maintenance Expenditure',
    'Other Operational Expenditure',
    'Total Operating Expenditure',
    'Cost per Kilometre',
    'Currency',
    'Actual Revenue',
    'Project-Defined ROI (%)',
    'Operating Surplus',
    'Data Completeness Status'
  ];

  const rows = allVehicles.map((v) => {
    const fuel = fuelByVehicle.get(v.vehicleId);
    const vehicleCompleteness =
      completenessStatus !== 'COMPLETE'
        ? completenessStatus
        : v.roi?.calculable
          ? 'COMPLETE'
          : 'INCOMPLETE_MEASUREMENTS';

    return [
      sanitizeCsvText(v.vehicleId),
      sanitizeCsvText(v.registrationNumber),
      sanitizeCsvText(v.model),
      sanitizeCsvText(v.type),
      formatCsvNumber(v.acquisitionCost),
      formatCsvNumber(v.actualMeasuredDistance),
      formatCsvNumber(fuel?.totalFuelConsumed ?? null),
      formatCsvNumber(fuel?.fuelEfficiency ?? null),
      formatCsvNumber(v.fuelPurchaseCost),
      formatCsvNumber(v.maintenanceExpenseCost),
      formatCsvNumber(v.otherOperationalExpenseCost),
      formatCsvNumber(v.totalOperatingCost),
      formatCsvNumber(v.costPerKilometre),
      sanitizeCsvText('INR'),
      formatCsvNumber(v.actualRevenue),
      formatCsvNumber(v.roi?.calculable ? v.roi.percentage : null),
      formatCsvNumber(v.operatingSurplus),
      sanitizeCsvText(vehicleCompleteness)
    ];
  });

  return {
    filename: buildExportFilename(
      reportType,
      firstPage?.appliedFilters,
      firstPage?.appliedFilters?.timezone || getApplicationTimezone()
    ),
    csv: serializeCsv(headers, rows),
    rowCount: rows.length
  };
};
