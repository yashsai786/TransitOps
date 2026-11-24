import Vehicle from '../models/Vehicle.js';
import Driver from '../models/Driver.js';
import Trip from '../models/Trip.js';
import MaintenanceLog from '../models/MaintenanceLog.js';
import FuelLog from '../models/FuelLog.js';
import Expense from '../models/Expense.js';
import { PERMISSIONS } from '../config/roles.js';
import { AppError } from '../utils/AppError.js';
import { ACTIVE_MAINTENANCE_STATUSES } from './tripValidationService.js';
import {
  COMPLIANCE_STATUSES,
  buildComplianceDateFilter,
  buildNonExpiredLicenseFilter,
  getApplicationTimezone,
  getLicenseWarningDays
} from '../utils/driverCompliance.js';

const KNOWN_VEHICLE_STATUSES = new Set(['Available', 'On Trip', 'In Shop', 'Retired']);

const getStartOfTodayInAppTimezone = (referenceDate = new Date()) => {
  const timeZone = getApplicationTimezone();
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  });
  const parts = formatter.formatToParts(referenceDate);
  const year = Number(parts.find((p) => p.type === 'year')?.value);
  const month = Number(parts.find((p) => p.type === 'month')?.value);
  const day = Number(parts.find((p) => p.type === 'day')?.value);
  return new Date(Date.UTC(year, month - 1, day));
};

const hasAny = (permissionSet, requiredList) =>
  requiredList.some((perm) => permissionSet.has(perm));

const getVehicleAndAvailabilityMetrics = async () => {
  const [statusRows, dispatchedVehicleIds, activeMaintenanceVehicleIds] = await Promise.all([
    Vehicle.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
    Trip.distinct('vehicle', { status: 'Dispatched' }),
    MaintenanceLog.distinct('vehicle', { status: { $in: ACTIVE_MAINTENANCE_STATUSES } })
  ]);

  let availableVehicles = 0;
  let onTripVehicles = 0;
  let inShopVehicles = 0;
  let retiredVehicles = 0;
  let otherStatusVehicles = 0;
  const unexpectedStatuses = [];

  for (const row of statusRows) {
    const status = row._id;
    const count = row.count || 0;
    if (status === 'Available') {
      availableVehicles = count;
    } else if (status === 'On Trip') {
      onTripVehicles = count;
    } else if (status === 'In Shop') {
      inShopVehicles = count;
    } else if (status === 'Retired') {
      retiredVehicles = count;
    } else if (KNOWN_VEHICLE_STATUSES.has(status) === false) {
      otherStatusVehicles += count;
      unexpectedStatuses.push({ status: status ?? 'Unknown', count });
    }
  }

  const totalVehicles =
    availableVehicles + onTripVehicles + inShopVehicles + retiredVehicles + otherStatusVehicles;
  const activeFleet = totalVehicles - retiredVehicles;

  const conflictingVehicleIds = [...new Set([
    ...dispatchedVehicleIds.map(String),
    ...activeMaintenanceVehicleIds.map(String)
  ])];

  const inconsistentAvailableVehicles =
    conflictingVehicleIds.length > 0
      ? await Vehicle.countDocuments({
          status: 'Available',
          _id: { $in: conflictingVehicleIds }
        })
      : 0;

  const operationallyEligibleVehicles = Math.max(
    0,
    availableVehicles - inconsistentAvailableVehicles
  );

  const utilizationPercentage =
    activeFleet > 0 ? Number(((onTripVehicles / activeFleet) * 100).toFixed(1)) : 0;

  const availabilityPercentage =
    activeFleet > 0 ? Number(((availableVehicles / activeFleet) * 100).toFixed(1)) : 0;

  return {
    vehicles: {
      totalVehicles,
      activeFleet,
      availableVehicles,
      onTripVehicles,
      inShopVehicles,
      retiredVehicles,
      ...(unexpectedStatuses.length > 0 ? { unexpectedStatuses } : {})
    },
    utilization: {
      label: 'Current Fleet Utilization',
      snapshotOnly: true,
      percentage: utilizationPercentage,
      numerator: onTripVehicles,
      denominator: activeFleet
    },
    availability: {
      label: 'Current Fleet Availability',
      percentage: availabilityPercentage,
      numerator: availableVehicles,
      denominator: activeFleet,
      operationallyEligibleVehicles,
      inconsistentAvailableVehicles
    }
  };
};

const getDriverMetrics = async (canViewCompliance, referenceDate) => {
  const dispatchedDriverIds = await Trip.distinct('driver', { status: 'Dispatched' });

  const facetPipeline = {
    statusCounts: [{ $group: { _id: '$status', count: { $sum: 1 } } }],
    eligibleDrivers: [
      {
        $match: {
          status: 'Available',
          ...buildNonExpiredLicenseFilter(referenceDate),
          ...(dispatchedDriverIds.length > 0 ? { _id: { $nin: dispatchedDriverIds } } : {})
        }
      },
      { $count: 'count' }
    ]
  };

  if (canViewCompliance) {
    facetPipeline.expiredLicenses = [
      { $match: buildComplianceDateFilter(COMPLIANCE_STATUSES.EXPIRED, referenceDate) },
      { $count: 'count' }
    ];
    facetPipeline.expiringSoonLicenses = [
      { $match: buildComplianceDateFilter(COMPLIANCE_STATUSES.EXPIRING_SOON, referenceDate) },
      { $count: 'count' }
    ];
  }

  const [facetResult] = await Driver.aggregate([{ $facet: facetPipeline }]);

  let availableDrivers = 0;
  let onTripDrivers = 0;
  let offDutyDrivers = 0;
  let suspendedDrivers = 0;
  let otherDrivers = 0;

  for (const row of facetResult?.statusCounts || []) {
    if (row._id === 'Available') availableDrivers = row.count || 0;
    else if (row._id === 'On Trip') onTripDrivers = row.count || 0;
    else if (row._id === 'Off Duty') offDutyDrivers = row.count || 0;
    else if (row._id === 'Suspended') suspendedDrivers = row.count || 0;
    else otherDrivers += row.count || 0;
  }

  const totalDrivers =
    availableDrivers + onTripDrivers + offDutyDrivers + suspendedDrivers + otherDrivers;
  const onDutyDrivers = availableDrivers + onTripDrivers;

  return {
    totalDrivers,
    availableDrivers,
    onTripDrivers,
    offDutyDrivers,
    suspendedDrivers,
    onDutyDrivers,
    eligibleDrivers: facetResult?.eligibleDrivers?.[0]?.count || 0,
    expiredLicenses: canViewCompliance
      ? facetResult?.expiredLicenses?.[0]?.count || 0
      : null,
    expiringSoonLicenses: canViewCompliance
      ? facetResult?.expiringSoonLicenses?.[0]?.count || 0
      : null,
    ...(canViewCompliance ? { licenseWarningDays: getLicenseWarningDays() } : {})
  };
};

const getTripMetrics = async () => {
  const statusRows = await Trip.aggregate([
    { $group: { _id: '$status', count: { $sum: 1 } } }
  ]);

  let draftTrips = 0;
  let activeTrips = 0;
  let completedTrips = 0;
  let cancelledTrips = 0;
  let otherTrips = 0;

  for (const row of statusRows) {
    if (row._id === 'Draft') draftTrips = row.count || 0;
    else if (row._id === 'Dispatched') activeTrips = row.count || 0;
    else if (row._id === 'Completed') completedTrips = row.count || 0;
    else if (row._id === 'Cancelled') cancelledTrips = row.count || 0;
    else otherTrips += row.count || 0;
  }

  const totalTrips = draftTrips + activeTrips + completedTrips + cancelledTrips + otherTrips;

  return {
    totalTrips,
    draftTrips,
    pendingDispatches: draftTrips,
    activeTrips,
    completedTrips,
    cancelledTrips
  };
};

const getMaintenanceMetrics = async (referenceDate) => {
  const todayStart = getStartOfTodayInAppTimezone(referenceDate);

  const [facetResult] = await MaintenanceLog.aggregate([
    {
      $facet: {
        statusCounts: [{ $group: { _id: '$status', count: { $sum: 1 } } }],
        overdueScheduled: [
          { $match: { status: 'Scheduled', startDate: { $lt: todayStart } } },
          { $count: 'count' }
        ]
      }
    }
  ]);

  let scheduledMaintenance = 0;
  let activeMaintenance = 0;
  let completedMaintenance = 0;
  let cancelledMaintenance = 0;

  for (const row of facetResult?.statusCounts || []) {
    if (row._id === 'Scheduled') scheduledMaintenance = row.count || 0;
    else if (row._id === 'In Progress') activeMaintenance = row.count || 0;
    else if (row._id === 'Completed') completedMaintenance = row.count || 0;
    else if (row._id === 'Cancelled') cancelledMaintenance = row.count || 0;
  }

  return {
    scheduledMaintenance,
    activeMaintenance,
    completedMaintenance,
    cancelledMaintenance,
    overdueScheduledMaintenance: facetResult?.overdueScheduled?.[0]?.count || 0
  };
};

/**
 * Aggregate real-time operational KPIs scoped strictly to the caller's RBAC permissions.
 * Unauthorized metric groups are returned as null (never disguised as zero counts).
 * @param {string[]} userPermissions
 */
export const getDashboardOverview = async (userPermissions = []) => {
  const permSet = new Set(Array.isArray(userPermissions) ? userPermissions : []);
  const referenceDate = new Date();

  const canReadVehicles = hasAny(permSet, [PERMISSIONS.VEHICLES_READ, PERMISSIONS.VEHICLES_MANAGE]);
  const canReadDrivers = hasAny(permSet, [
    PERMISSIONS.DRIVERS_READ,
    PERMISSIONS.DRIVERS_MANAGE,
    PERMISSIONS.DRIVERS_SAFETY_READ,
    PERMISSIONS.DRIVERS_COMPLIANCE_READ
  ]);
  const canViewDriverCompliance = hasAny(permSet, [
    PERMISSIONS.DRIVERS_MANAGE,
    PERMISSIONS.DRIVERS_SAFETY_READ,
    PERMISSIONS.DRIVERS_COMPLIANCE_READ
  ]);
  const canReadTrips = hasAny(permSet, [PERMISSIONS.TRIPS_READ, PERMISSIONS.TRIPS_MANAGE]);
  const canReadMaintenance = hasAny(permSet, [
    PERMISSIONS.MAINTENANCE_READ,
    PERMISSIONS.MAINTENANCE_MANAGE
  ]);

  const [vehicleResult, drivers, trips, maintenance] = await Promise.all([
    canReadVehicles ? getVehicleAndAvailabilityMetrics() : Promise.resolve(null),
    canReadDrivers ? getDriverMetrics(canViewDriverCompliance, referenceDate) : Promise.resolve(null),
    canReadTrips ? getTripMetrics() : Promise.resolve(null),
    canReadMaintenance ? getMaintenanceMetrics(referenceDate) : Promise.resolve(null)
  ]);

  return {
    vehicles: vehicleResult?.vehicles || null,
    drivers,
    trips,
    maintenance,
    utilization: vehicleResult?.utilization || null,
    availability: vehicleResult?.availability || null,
    authorizedSections: {
      vehicles: canReadVehicles,
      drivers: canReadDrivers,
      driverCompliance: canViewDriverCompliance,
      trips: canReadTrips,
      maintenance: canReadMaintenance,
      utilization: canReadVehicles,
      availability: canReadVehicles
    },
    generatedAt: referenceDate.toISOString()
  };
};

const parseBoundedLimit = (rawLimit, defaultLimit, maxLimit) => {
  if (rawLimit === undefined || rawLimit === null || String(rawLimit).trim() === '') {
    return defaultLimit;
  }
  const str = String(rawLimit).trim();
  if (!/^\d+$/.test(str)) {
    throw new AppError('limit must be a positive integer.', 400, 'VALIDATION_ERROR');
  }
  const parsed = Number.parseInt(str, 10);
  if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > maxLimit) {
    throw new AppError(
      `limit must be an integer between 1 and ${maxLimit}.`,
      400,
      'VALIDATION_ERROR'
    );
  }
  return parsed;
};

/**
 * Derive recent operational activity from reliable stored record timestamps across authorized modules.
 * Does not fabricate historical timestamps or claim to be a complete audit trail.
 */
export const getDashboardActivity = async (userPermissions = [], rawLimit) => {
  const limit = parseBoundedLimit(rawLimit, 10, 50);
  const permSet = new Set(Array.isArray(userPermissions) ? userPermissions : []);

  const canReadVehicles = hasAny(permSet, [PERMISSIONS.VEHICLES_READ, PERMISSIONS.VEHICLES_MANAGE]);
  const canReadDrivers = hasAny(permSet, [
    PERMISSIONS.DRIVERS_READ,
    PERMISSIONS.DRIVERS_MANAGE,
    PERMISSIONS.DRIVERS_SAFETY_READ,
    PERMISSIONS.DRIVERS_COMPLIANCE_READ
  ]);
  const canReadTrips = hasAny(permSet, [PERMISSIONS.TRIPS_READ, PERMISSIONS.TRIPS_MANAGE]);
  const canReadMaintenance = hasAny(permSet, [
    PERMISSIONS.MAINTENANCE_READ,
    PERMISSIONS.MAINTENANCE_MANAGE
  ]);
  const canReadFuel = hasAny(permSet, [
    PERMISSIONS.FUEL_READ,
    PERMISSIONS.FUEL_MANAGE,
    PERMISSIONS.FINANCE_READ
  ]);
  const canReadExpenses = hasAny(permSet, [
    PERMISSIONS.EXPENSES_READ,
    PERMISSIONS.EXPENSES_MANAGE,
    PERMISSIONS.FINANCE_READ
  ]);

  const [vehicles, drivers, trips, maintenanceLogs, fuelLogs, expenses] = await Promise.all([
    canReadVehicles
      ? Vehicle.find({})
          .select('registrationNumber model type status createdAt')
          .sort({ createdAt: -1 })
          .limit(limit)
          .lean()
      : Promise.resolve([]),
    canReadDrivers
      ? Driver.find({})
          .select('name licenseCategory status createdAt')
          .sort({ createdAt: -1 })
          .limit(limit)
          .lean()
      : Promise.resolve([]),
    canReadTrips
      ? Trip.find({})
          .select('source destination status createdAt dispatchedAt completedAt cancelledAt')
          .sort({ updatedAt: -1, createdAt: -1 })
          .limit(limit * 2)
          .lean()
      : Promise.resolve([]),
    canReadMaintenance
      ? MaintenanceLog.find({})
          .populate('vehicle', 'registrationNumber')
          .select('vehicle maintenanceType status cost createdAt startedAt completionDate cancelledAt')
          .sort({ updatedAt: -1, createdAt: -1 })
          .limit(limit * 2)
          .lean()
      : Promise.resolve([]),
    canReadFuel
      ? FuelLog.find({})
          .populate('vehicle', 'registrationNumber')
          .select('vehicle liters cost createdAt')
          .sort({ createdAt: -1 })
          .limit(limit)
          .lean()
      : Promise.resolve([]),
    canReadExpenses
      ? Expense.find({})
          .populate('vehicle', 'registrationNumber')
          .select('vehicle category amount sourceType createdAt')
          .sort({ createdAt: -1 })
          .limit(limit)
          .lean()
      : Promise.resolve([])
  ]);

  const events = [];

  for (const v of vehicles) {
    if (v.createdAt) {
      events.push({
        id: `vehicle-reg-${v._id}`,
        type: 'vehicle_registered',
        title: 'Vehicle Registered',
        description: `${v.registrationNumber} (${v.model} · ${v.type}) added to fleet.`,
        timestamp: new Date(v.createdAt).toISOString(),
        entityType: 'vehicle',
        entityId: String(v._id),
        status: v.status
      });
    }
  }

  for (const d of drivers) {
    if (d.createdAt) {
      events.push({
        id: `driver-reg-${d._id}`,
        type: 'driver_registered',
        title: 'Driver Registered',
        description: `${d.name} (${d.licenseCategory}) onboarded.`,
        timestamp: new Date(d.createdAt).toISOString(),
        entityType: 'driver',
        entityId: String(d._id),
        status: d.status
      });
    }
  }

  for (const t of trips) {
    const routeLabel = `${t.source} → ${t.destination}`;
    if (t.createdAt) {
      events.push({
        id: `trip-created-${t._id}`,
        type: 'trip_created',
        title: 'Trip Planned',
        description: `${routeLabel}`,
        timestamp: new Date(t.createdAt).toISOString(),
        entityType: 'trip',
        entityId: String(t._id),
        status: 'Draft'
      });
    }
    if (t.dispatchedAt) {
      events.push({
        id: `trip-dispatched-${t._id}`,
        type: 'trip_dispatched',
        title: 'Trip Dispatched',
        description: `${routeLabel}`,
        timestamp: new Date(t.dispatchedAt).toISOString(),
        entityType: 'trip',
        entityId: String(t._id),
        status: 'Dispatched'
      });
    }
    if (t.completedAt) {
      events.push({
        id: `trip-completed-${t._id}`,
        type: 'trip_completed',
        title: 'Trip Completed',
        description: `${routeLabel}`,
        timestamp: new Date(t.completedAt).toISOString(),
        entityType: 'trip',
        entityId: String(t._id),
        status: 'Completed'
      });
    }
    if (t.cancelledAt) {
      events.push({
        id: `trip-cancelled-${t._id}`,
        type: 'trip_cancelled',
        title: 'Trip Cancelled',
        description: `${routeLabel}`,
        timestamp: new Date(t.cancelledAt).toISOString(),
        entityType: 'trip',
        entityId: String(t._id),
        status: 'Cancelled'
      });
    }
  }

  for (const m of maintenanceLogs) {
    const reg = m.vehicle?.registrationNumber || 'Vehicle';
    if (m.createdAt) {
      events.push({
        id: `maint-scheduled-${m._id}`,
        type: 'maintenance_scheduled',
        title: 'Maintenance Scheduled',
        description: `${m.maintenanceType} for ${reg}`,
        timestamp: new Date(m.createdAt).toISOString(),
        entityType: 'maintenance',
        entityId: String(m._id),
        status: 'Scheduled'
      });
    }
    if (m.startedAt) {
      events.push({
        id: `maint-started-${m._id}`,
        type: 'maintenance_started',
        title: 'Maintenance Started',
        description: `${m.maintenanceType} for ${reg} (Vehicle In Shop)`,
        timestamp: new Date(m.startedAt).toISOString(),
        entityType: 'maintenance',
        entityId: String(m._id),
        status: 'In Progress'
      });
    }
    if (m.completionDate) {
      events.push({
        id: `maint-completed-${m._id}`,
        type: 'maintenance_completed',
        title: 'Maintenance Completed',
        description: `${m.maintenanceType} for ${reg}`,
        timestamp: new Date(m.completionDate).toISOString(),
        entityType: 'maintenance',
        entityId: String(m._id),
        status: 'Completed'
      });
    }
    if (m.cancelledAt) {
      events.push({
        id: `maint-cancelled-${m._id}`,
        type: 'maintenance_cancelled',
        title: 'Maintenance Cancelled',
        description: `${m.maintenanceType} for ${reg}`,
        timestamp: new Date(m.cancelledAt).toISOString(),
        entityType: 'maintenance',
        entityId: String(m._id),
        status: 'Cancelled'
      });
    }
  }

  for (const f of fuelLogs) {
    const reg = f.vehicle?.registrationNumber || 'Vehicle';
    if (f.createdAt) {
      events.push({
        id: `fuel-recorded-${f._id}`,
        type: 'fuel_recorded',
        title: 'Fuel Purchase Recorded',
        description: `${f.liters} L (₹${Number(f.cost).toLocaleString('en-IN')}) for ${reg}`,
        timestamp: new Date(f.createdAt).toISOString(),
        entityType: 'fuel',
        entityId: String(f._id),
        status: null
      });
    }
  }

  for (const e of expenses) {
    const reg = e.vehicle?.registrationNumber || 'Vehicle';
    if (e.createdAt) {
      events.push({
        id: `expense-recorded-${e._id}`,
        type: 'expense_recorded',
        title: 'Operational Expense Recorded',
        description: `${e.category} (₹${Number(e.amount).toLocaleString('en-IN')}) for ${reg}`,
        timestamp: new Date(e.createdAt).toISOString(),
        entityType: 'expense',
        entityId: String(e._id),
        status: e.sourceType || null
      });
    }
  }

  events.sort((a, b) => {
    const diff = new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime();
    if (diff !== 0) {
      return diff;
    }
    return a.id.localeCompare(b.id);
  });

  const activities = events.slice(0, limit);

  return {
    activities,
    count: activities.length,
    limit,
    generatedAt: new Date().toISOString()
  };
};

const SEVERITY_PRIORITY = {
  Critical: 0,
  Warning: 1,
  Information: 2
};

/**
 * Generate actionable operational alerts from persisted compliance, maintenance, and resource states,
 * filtered strictly by caller RBAC permissions.
 */
export const getDashboardAlerts = async (userPermissions = [], rawLimit) => {
  const limit = parseBoundedLimit(rawLimit, 20, 50);
  const permSet = new Set(Array.isArray(userPermissions) ? userPermissions : []);
  const referenceDate = new Date();
  const todayStart = getStartOfTodayInAppTimezone(referenceDate);

  const canReadVehicles = hasAny(permSet, [PERMISSIONS.VEHICLES_READ, PERMISSIONS.VEHICLES_MANAGE]);
  const canReadDrivers = hasAny(permSet, [
    PERMISSIONS.DRIVERS_READ,
    PERMISSIONS.DRIVERS_MANAGE,
    PERMISSIONS.DRIVERS_SAFETY_READ,
    PERMISSIONS.DRIVERS_COMPLIANCE_READ
  ]);
  const canViewDriverCompliance = hasAny(permSet, [
    PERMISSIONS.DRIVERS_MANAGE,
    PERMISSIONS.DRIVERS_SAFETY_READ,
    PERMISSIONS.DRIVERS_COMPLIANCE_READ
  ]);
  const canReadTrips = hasAny(permSet, [PERMISSIONS.TRIPS_READ, PERMISSIONS.TRIPS_MANAGE]);
  const canReadMaintenance = hasAny(permSet, [
    PERMISSIONS.MAINTENANCE_READ,
    PERMISSIONS.MAINTENANCE_MANAGE
  ]);

  const [
    expiredDrivers,
    expiringDrivers,
    overdueMaintenance,
    draftTripCount,
    dispatchedTrips,
    activeMaintenanceOrders,
    availableVehicles,
    onTripVehicles,
    onTripDrivers
  ] = await Promise.all([
    canViewDriverCompliance
      ? Driver.find(buildComplianceDateFilter(COMPLIANCE_STATUSES.EXPIRED, referenceDate))
          .select('name licenseCategory licenseExpiryDate status')
          .limit(limit)
          .lean()
      : Promise.resolve([]),
    canViewDriverCompliance
      ? Driver.find(buildComplianceDateFilter(COMPLIANCE_STATUSES.EXPIRING_SOON, referenceDate))
          .select('name licenseCategory licenseExpiryDate status')
          .limit(limit)
          .lean()
      : Promise.resolve([]),
    canReadMaintenance
      ? MaintenanceLog.find({ status: 'Scheduled', startDate: { $lt: todayStart } })
          .populate('vehicle', 'registrationNumber')
          .select('vehicle maintenanceType startDate')
          .sort({ startDate: 1 })
          .limit(limit)
          .lean()
      : Promise.resolve([]),
    canReadTrips ? Trip.countDocuments({ status: 'Draft' }) : Promise.resolve(0),
    canReadVehicles || canReadDrivers
      ? Trip.find({ status: 'Dispatched' }).select('vehicle driver').lean()
      : Promise.resolve([]),
    canReadVehicles
      ? MaintenanceLog.find({ status: { $in: ACTIVE_MAINTENANCE_STATUSES } })
          .select('vehicle')
          .lean()
      : Promise.resolve([]),
    canReadVehicles
      ? Vehicle.find({ status: 'Available' }).select('registrationNumber').lean()
      : Promise.resolve([]),
    canReadVehicles
      ? Vehicle.find({ status: 'On Trip' }).select('registrationNumber').lean()
      : Promise.resolve([]),
    canReadDrivers
      ? Driver.find({ status: 'On Trip' }).select('name').lean()
      : Promise.resolve([])
  ]);

  const alerts = [];

  for (const d of expiredDrivers) {
    alerts.push({
      id: `alert-driver-expired-${d._id}`,
      type: 'driver_license_expired',
      severity: 'Critical',
      title: 'Expired Driver Licence',
      description: `${d.name} (${d.licenseCategory}) holds an expired licence.`,
      entityType: 'driver',
      entityId: String(d._id),
      relevantDate: d.licenseExpiryDate ? new Date(d.licenseExpiryDate).toISOString() : null,
      suggestedAction: { label: 'Review Drivers', path: '/drivers' }
    });
  }

  for (const d of expiringDrivers) {
    alerts.push({
      id: `alert-driver-expiring-${d._id}`,
      type: 'driver_license_expiring',
      severity: 'Warning',
      title: 'Licence Expiring Soon',
      description: `${d.name} (${d.licenseCategory}) licence expires within ${getLicenseWarningDays()} days.`,
      entityType: 'driver',
      entityId: String(d._id),
      relevantDate: d.licenseExpiryDate ? new Date(d.licenseExpiryDate).toISOString() : null,
      suggestedAction: { label: 'Review Drivers', path: '/drivers' }
    });
  }

  for (const m of overdueMaintenance) {
    const reg = m.vehicle?.registrationNumber || 'Vehicle';
    alerts.push({
      id: `alert-maint-overdue-${m._id}`,
      type: 'maintenance_overdue_scheduled',
      severity: 'Warning',
      title: 'Overdue Scheduled Maintenance',
      description: `${m.maintenanceType} for ${reg} passed its scheduled start date.`,
      entityType: 'maintenance',
      entityId: String(m._id),
      relevantDate: m.startDate ? new Date(m.startDate).toISOString() : null,
      suggestedAction: { label: 'Open Maintenance', path: '/maintenance' }
    });
  }

  // Operational Consistency Checks
  const dispatchedVehicleSet = new Set(dispatchedTrips.map((t) => String(t.vehicle)));
  const dispatchedDriverSet = new Set(dispatchedTrips.map((t) => String(t.driver)));
  const activeMaintVehicleSet = new Set(activeMaintenanceOrders.map((m) => String(m.vehicle)));

  if (canReadVehicles) {
    for (const v of availableVehicles) {
      const vid = String(v._id);
      if (activeMaintVehicleSet.has(vid)) {
        alerts.push({
          id: `alert-cons-avail-maint-${vid}`,
          type: 'vehicle_maintenance_inconsistency',
          severity: 'Critical',
          title: 'Vehicle Status Conflict (Maintenance)',
          description: `${v.registrationNumber} is marked Available while an In Progress maintenance order exists.`,
          entityType: 'vehicle',
          entityId: vid,
          relevantDate: null,
          suggestedAction: { label: 'Inspect Fleet', path: '/vehicles' }
        });
      }
      if (dispatchedVehicleSet.has(vid)) {
        alerts.push({
          id: `alert-cons-avail-trip-${vid}`,
          type: 'vehicle_dispatch_inconsistency',
          severity: 'Critical',
          title: 'Vehicle Status Conflict (Dispatch)',
          description: `${v.registrationNumber} is marked Available while assigned to a Dispatched trip.`,
          entityType: 'vehicle',
          entityId: vid,
          relevantDate: null,
          suggestedAction: { label: 'Inspect Fleet', path: '/vehicles' }
        });
      }
    }

    for (const v of onTripVehicles) {
      const vid = String(v._id);
      if (!dispatchedVehicleSet.has(vid)) {
        alerts.push({
          id: `alert-cons-orphan-veh-${vid}`,
          type: 'vehicle_orphan_on_trip',
          severity: 'Warning',
          title: 'Vehicle On Trip Without Active Dispatch',
          description: `${v.registrationNumber} is marked On Trip with no matching Dispatched trip.`,
          entityType: 'vehicle',
          entityId: vid,
          relevantDate: null,
          suggestedAction: { label: 'Inspect Fleet', path: '/vehicles' }
        });
      }
    }
  }

  if (canReadDrivers) {
    for (const d of onTripDrivers) {
      const did = String(d._id);
      if (!dispatchedDriverSet.has(did)) {
        alerts.push({
          id: `alert-cons-orphan-drv-${did}`,
          type: 'driver_orphan_on_trip',
          severity: 'Warning',
          title: 'Driver On Trip Without Active Dispatch',
          description: `${d.name} is marked On Trip with no matching Dispatched trip.`,
          entityType: 'driver',
          entityId: did,
          relevantDate: null,
          suggestedAction: { label: 'Review Drivers', path: '/drivers' }
        });
      }
    }
  }

  if (canReadTrips && draftTripCount > 0) {
    alerts.push({
      id: 'alert-info-pending-dispatches',
      type: 'pending_dispatches_info',
      severity: 'Information',
      title: 'Pending Draft Dispatches',
      description: `${draftTripCount} Draft trip(s) are awaiting dispatch confirmation.`,
      entityType: 'trip',
      entityId: null,
      relevantDate: null,
      suggestedAction: { label: 'Open Dispatches', path: '/dispatches' }
    });
  }

  alerts.sort((a, b) => {
    const sevDiff =
      (SEVERITY_PRIORITY[a.severity] ?? 99) - (SEVERITY_PRIORITY[b.severity] ?? 99);
    if (sevDiff !== 0) {
      return sevDiff;
    }
    return a.id.localeCompare(b.id);
  });

  const countsBySeverity = {
    critical: alerts.filter((a) => a.severity === 'Critical').length,
    warning: alerts.filter((a) => a.severity === 'Warning').length,
    information: alerts.filter((a) => a.severity === 'Information').length
  };

  const slicedAlerts = alerts.slice(0, limit);

  return {
    alerts: slicedAlerts,
    totalAlerts: alerts.length,
    countsBySeverity,
    generatedAt: referenceDate.toISOString()
  };
};
