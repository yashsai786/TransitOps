import Vehicle from '../models/Vehicle.js';
import Driver from '../models/Driver.js';
import Trip from '../models/Trip.js';
import MaintenanceLog from '../models/MaintenanceLog.js';
import { PERMISSIONS } from '../config/roles.js';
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
