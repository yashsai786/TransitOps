import mongoose from 'mongoose';
import Vehicle from '../models/Vehicle.js';
import Trip from '../models/Trip.js';
import FuelLog from '../models/FuelLog.js';
import { PERMISSIONS } from '../config/roles.js';
import { AppError } from '../utils/AppError.js';
import { getApplicationTimezone } from '../utils/driverCompliance.js';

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
