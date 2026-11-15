import { useState, useEffect, useRef, useMemo } from 'react';
import {
  X,
  AlertCircle,
  Loader2,
  Save,
  Plus,
  AlertTriangle,
  Search,
  Truck,
  User,
  Navigation,
  Clock,
  Route as RouteIcon,
  RotateCcw,
  Info
} from 'lucide-react';
import {
  createTrip,
  updateTrip,
  getEligibleVehicles,
  getEligibleDrivers
} from '../../services/tripService.js';
import {
  calculateRoute,
  formatDurationMinutes
} from '../../services/routingService.js';
import { LocationSearch } from '../routing/LocationSearch.jsx';
import { RouteMap } from '../routing/RouteMap.jsx';
import { StatusBadge } from '../StatusBadge.jsx';
import { useAuth } from '../../hooks/useAuth.js';

const formatExpiryDate = (value) => {
  if (!value) {
    return '—';
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return '—';
  }
  return date.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC'
  });
};

const geoPointToCoords = (geoPoint) => {
  if (
    geoPoint?.type === 'Point' &&
    Array.isArray(geoPoint.coordinates) &&
    geoPoint.coordinates.length === 2 &&
    Number.isFinite(geoPoint.coordinates[0]) &&
    Number.isFinite(geoPoint.coordinates[1])
  ) {
    return {
      longitude: geoPoint.coordinates[0],
      latitude: geoPoint.coordinates[1]
    };
  }
  return null;
};

const getInitialRouteOptions = (initialTrip) => {
  if (
    initialTrip?.routeGeometry?.type === 'LineString' &&
    Array.isArray(initialTrip.routeGeometry.coordinates) &&
    initialTrip.routeGeometry.coordinates.length >= 2
  ) {
    return [
      {
        distanceKm: initialTrip.plannedDistance ?? 0,
        durationMinutes: initialTrip.estimatedDuration ?? null,
        geometry: initialTrip.routeGeometry,
        provider: initialTrip.routingProvider || 'osrm'
      }
    ];
  }
  return [];
};

const mapRouteError = (err) => {
  if (!err) {
    return null;
  }
  if (err.status === 401 || err.status === 403) {
    return 'You are not authorized to calculate road routes.';
  }
  if (err.status === 422) {
    return err.message || 'No drivable road route could be found between the selected locations.';
  }
  if (err.status === 429) {
    return 'Routing rate limit reached. Please wait a moment and retry, or enter distance manually.';
  }
  if (err.status === 504) {
    return 'Route calculation timed out. Please retry or use manual distance entry.';
  }
  if (err.isNetworkError || err.status === 0 || err.status >= 500) {
    return 'Routing service is temporarily unavailable. You can still plan this trip manually.';
  }
  return err.message || 'Unable to calculate route. Please verify coordinates or plan manually.';
};

const getInitialFormState = (initialTrip) => ({
  source: initialTrip?.source || '',
  destination: initialTrip?.destination || '',
  cargoWeight:
    initialTrip?.cargoWeight !== undefined && initialTrip?.cargoWeight !== null
      ? String(initialTrip.cargoWeight)
      : '',
  plannedDistance:
    initialTrip?.plannedDistance !== undefined && initialTrip?.plannedDistance !== null
      ? String(initialTrip.plannedDistance)
      : '',
  vehicle: initialTrip?.vehicle?._id || (typeof initialTrip?.vehicle === 'string' ? initialTrip.vehicle : ''),
  driver: initialTrip?.driver?._id || (typeof initialTrip?.driver === 'string' ? initialTrip.driver : '')
});

const mapTripApiError = (error) => {
  if (!error) {
    return null;
  }

  if (error.isNetworkError || error.status === 0 || error.status >= 500) {
    return 'Unable to reach the trip service right now. Your entered details have been preserved.';
  }

  if (error.status === 409) {
    return error.message || 'The selected resource or trip status conflicts with current operational rules.';
  }

  if (error.status === 403) {
    return 'You do not have permission to create or edit trips.';
  }

  if (error.status === 404) {
    return error.message || 'The trip or selected resource no longer exists.';
  }

  if (error.status === 400 && error.message) {
    return error.message;
  }

  return 'Unable to save trip details. Please verify your entries and try again.';
};

/**
 * Reusable modal form for creating a Draft trip or editing an existing Draft trip.
 * Uses real eligible vehicle and driver lookups without mutating resource statuses.
 */
export const TripForm = ({
  isOpen,
  initialTrip = null,
  onClose,
  onSuccess
}) => {
  const { hasAnyPermission } = useAuth();
  const canViewSafetyScore = hasAnyPermission(['drivers:manage', 'drivers:safety:read']);

  const isEditMode = Boolean(initialTrip?._id);
  const isNonDraftLocked = isEditMode && initialTrip?.status !== 'Draft';

  const initialSnapshot = useMemo(
    () => getInitialFormState(initialTrip),
    [initialTrip]
  );

  const [formData, setFormData] = useState(initialSnapshot);
  const [fieldErrors, setFieldErrors] = useState({});
  const [apiError, setApiError] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showDiscardConfirm, setShowDiscardConfirm] = useState(false);

  const [vehicleSearch, setVehicleSearch] = useState('');
  const [driverSearch, setDriverSearch] = useState('');

  const [eligibleVehicles, setEligibleVehicles] = useState([]);
  const [vehiclesLoading, setVehiclesLoading] = useState(false);
  const [vehiclesError, setVehiclesError] = useState(null);
  const [vehicleConflictNote, setVehicleConflictNote] = useState(null);

  const [eligibleDrivers, setEligibleDrivers] = useState([]);
  const [driversLoading, setDriversLoading] = useState(false);
  const [driversError, setDriversError] = useState(null);
  const [driverConflictNote, setDriverConflictNote] = useState(null);
  const [lookupRefreshNonce, setLookupRefreshNonce] = useState(0);

  const [sourceCoords, setSourceCoords] = useState(() =>
    geoPointToCoords(initialTrip?.sourceCoordinates)
  );
  const [destinationCoords, setDestinationCoords] = useState(() =>
    geoPointToCoords(initialTrip?.destinationCoordinates)
  );
  const [routeOptions, setRouteOptions] = useState(() =>
    getInitialRouteOptions(initialTrip)
  );
  const [selectedRouteIndex, setSelectedRouteIndex] = useState(0);
  const [routeProvider, setRouteProvider] = useState(
    () => initialTrip?.routingProvider || null
  );
  const [routeLoading, setRouteLoading] = useState(false);
  const [routeError, setRouteError] = useState(null);

  const isSubmittingRef = useRef(false);
  const routeInFlightRef = useRef(false);
  const routeAbortRef = useRef(null);
  const firstInputRef = useRef(null);
  const vehicleReqSeqRef = useRef(0);
  const driverReqSeqRef = useRef(0);

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    setFormData(initialSnapshot);
    setFieldErrors({});
    setApiError(null);
    setShowDiscardConfirm(false);
    setVehicleSearch('');
    setDriverSearch('');
    setVehicleConflictNote(null);
    setDriverConflictNote(null);
    setSourceCoords(geoPointToCoords(initialTrip?.sourceCoordinates));
    setDestinationCoords(geoPointToCoords(initialTrip?.destinationCoordinates));
    setRouteOptions(getInitialRouteOptions(initialTrip));
    setSelectedRouteIndex(0);
    setRouteProvider(initialTrip?.routingProvider || null);
    setRouteError(null);
    setRouteLoading(false);

    requestAnimationFrame(() => {
      firstInputRef.current?.focus();
    });

    return () => {
      if (routeAbortRef.current) {
        routeAbortRef.current.abort();
      }
    };
  }, [isOpen, initialSnapshot, initialTrip]);

  // Fetch eligible vehicles whenever modal opens, cargoWeight changes, or vehicleSearch changes
  useEffect(() => {
    if (!isOpen) {
      return undefined;
    }

    const controller = new AbortController();
    const seq = ++vehicleReqSeqRef.current;

    const timer = setTimeout(async () => {
      setVehiclesLoading(true);
      setVehiclesError(null);

      const parsedWeight = Number(formData.cargoWeight);
      const validWeight =
        formData.cargoWeight.trim() !== '' && Number.isFinite(parsedWeight) && parsedWeight > 0
          ? parsedWeight
          : undefined;

      try {
        const result = await getEligibleVehicles(
          {
            cargoWeight: validWeight,
            search: vehicleSearch,
            limit: 50
          },
          { signal: controller.signal }
        );

        if (seq !== vehicleReqSeqRef.current || controller.signal.aborted) {
          return;
        }

        const fetchedVehicles = result.vehicles;
        setEligibleVehicles(fetchedVehicles);

        // Verify whether current selected vehicle remains eligible
        setFormData((prev) => {
          if (!prev.vehicle) {
            setVehicleConflictNote(null);
            return prev;
          }

          const stillEligible = fetchedVehicles.some((v) => v._id === prev.vehicle);
          if (stillEligible) {
            setVehicleConflictNote(null);
            return prev;
          }

          // When searching, do not clear a valid selection solely because search narrowed the list
          if (vehicleSearch.trim().length > 0) {
            return prev;
          }

          const savedVehicle =
            isEditMode && initialTrip?.vehicle?._id === prev.vehicle
              ? initialTrip.vehicle
              : null;

          const reason = savedVehicle
            ? `Previously assigned vehicle ${savedVehicle.registrationNumber} (${savedVehicle.status}, max ${savedVehicle.maxLoadCapacity} kg) is no longer eligible. Select a valid replacement.`
            : 'Previously selected vehicle is no longer eligible for this cargo weight or operational status. Please select an eligible vehicle.';

          setVehicleConflictNote(reason);
          return { ...prev, vehicle: '' };
        });
      } catch (err) {
        if (err?.code === 'ERR_CANCELED' || controller.signal.aborted) {
          return;
        }
        if (seq !== vehicleReqSeqRef.current) {
          return;
        }
        setVehiclesError(err?.message || 'Unable to load eligible vehicles.');
      } finally {
        if (seq === vehicleReqSeqRef.current && !controller.signal.aborted) {
          setVehiclesLoading(false);
        }
      }
    }, 200);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [isOpen, formData.cargoWeight, vehicleSearch, isEditMode, initialTrip, lookupRefreshNonce]);

  // Fetch eligible drivers whenever modal opens or driverSearch changes
  useEffect(() => {
    if (!isOpen) {
      return undefined;
    }

    const controller = new AbortController();
    const seq = ++driverReqSeqRef.current;

    const timer = setTimeout(async () => {
      setDriversLoading(true);
      setDriversError(null);

      try {
        const result = await getEligibleDrivers(
          {
            search: driverSearch,
            limit: 50
          },
          { signal: controller.signal }
        );

        if (seq !== driverReqSeqRef.current || controller.signal.aborted) {
          return;
        }

        const fetchedDrivers = result.drivers;
        setEligibleDrivers(fetchedDrivers);

        setFormData((prev) => {
          if (!prev.driver) {
            setDriverConflictNote(null);
            return prev;
          }

          const stillEligible = fetchedDrivers.some((d) => d._id === prev.driver);
          if (stillEligible) {
            setDriverConflictNote(null);
            return prev;
          }

          if (driverSearch.trim().length > 0) {
            return prev;
          }

          const savedDriver =
            isEditMode && initialTrip?.driver?._id === prev.driver
              ? initialTrip.driver
              : null;

          const reason = savedDriver
            ? `Previously assigned driver ${savedDriver.name} (${savedDriver.status}) is no longer eligible. Select a valid replacement.`
            : 'Previously selected driver is no longer eligible for dispatch. Please select an eligible driver.';

          setDriverConflictNote(reason);
          return { ...prev, driver: '' };
        });
      } catch (err) {
        if (err?.code === 'ERR_CANCELED' || controller.signal.aborted) {
          return;
        }
        if (seq !== driverReqSeqRef.current) {
          return;
        }
        setDriversError(err?.message || 'Unable to load eligible drivers.');
      } finally {
        if (seq === driverReqSeqRef.current && !controller.signal.aborted) {
          setDriversLoading(false);
        }
      }
    }, 200);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [isOpen, driverSearch, isEditMode, initialTrip, lookupRefreshNonce]);

  const isDirty = useMemo(() => {
    return (
      formData.source !== initialSnapshot.source ||
      formData.destination !== initialSnapshot.destination ||
      formData.cargoWeight !== initialSnapshot.cargoWeight ||
      formData.plannedDistance !== initialSnapshot.plannedDistance ||
      formData.vehicle !== initialSnapshot.vehicle ||
      formData.driver !== initialSnapshot.driver
    );
  }, [formData, initialSnapshot]);

  const selectedVehicle = useMemo(
    () => eligibleVehicles.find((v) => v._id === formData.vehicle) || null,
    [eligibleVehicles, formData.vehicle]
  );

  const selectedDriver = useMemo(
    () => eligibleDrivers.find((d) => d._id === formData.driver) || null,
    [eligibleDrivers, formData.driver]
  );

  const capacityMetrics = useMemo(() => {
    if (!selectedVehicle) {
      return null;
    }

    const maxCapacity = selectedVehicle.maxLoadCapacity;
    const hasValidMaxCapacity =
      typeof maxCapacity === 'number' && Number.isFinite(maxCapacity) && maxCapacity > 0;

    const rawWeight = formData.cargoWeight.trim();
    const parsedWeight = rawWeight !== '' ? Number(rawWeight) : NaN;
    const hasValidWeight = Number.isFinite(parsedWeight) && parsedWeight > 0;

    if (!hasValidMaxCapacity) {
      return {
        hasValidMaxCapacity: false,
        maxCapacity: 0,
        enteredWeight: hasValidWeight ? parsedWeight : null,
        remainingCapacity: null,
        utilizationPercent: null,
        isExceeded: false
      };
    }

    if (!hasValidWeight) {
      return {
        hasValidMaxCapacity: true,
        maxCapacity,
        enteredWeight: null,
        remainingCapacity: maxCapacity,
        utilizationPercent: 0,
        isExceeded: false
      };
    }

    const remainingCapacity = maxCapacity - parsedWeight;
    const utilizationPercent = Number(((parsedWeight / maxCapacity) * 100).toFixed(1));
    const isExceeded = parsedWeight > maxCapacity;

    return {
      hasValidMaxCapacity: true,
      maxCapacity,
      enteredWeight: parsedWeight,
      remainingCapacity,
      utilizationPercent,
      isExceeded
    };
  }, [selectedVehicle, formData.cargoWeight]);

  const isCapacityInvalid = Boolean(
    capacityMetrics && (!capacityMetrics.hasValidMaxCapacity || capacityMetrics.isExceeded)
  );

  useEffect(() => {
    if (!isOpen) {
      return undefined;
    }

    const handleKeyDown = (event) => {
      if (event.key === 'Escape' && !isSubmitting) {
        if (isDirty) {
          setShowDiscardConfirm(true);
        } else {
          onClose();
        }
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isDirty, isSubmitting, onClose]);

  if (!isOpen) {
    return null;
  }

  const handleRequestClose = () => {
    if (isSubmitting) {
      return;
    }
    if (isDirty) {
      setShowDiscardConfirm(true);
      return;
    }
    onClose();
  };

  const handleFieldChange = (field, value) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
    if (field === 'plannedDistance' && routeOptions.length > 0) {
      // Manual plannedDistance override clears active OSRM route verification
      setRouteOptions([]);
      setSelectedRouteIndex(0);
      setRouteProvider(null);
      setSourceCoords(null);
      setDestinationCoords(null);
    }
    if (field === 'vehicle') {
      setVehicleConflictNote(null);
    }
    if (field === 'driver') {
      setDriverConflictNote(null);
    }
    if (fieldErrors[field]) {
      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
    if (apiError) {
      setApiError(null);
    }
  };

  const invalidateCalculatedRoute = () => {
    setRouteOptions([]);
    setSelectedRouteIndex(0);
    setRouteProvider(null);
    setRouteError(null);
  };

  const handleSourceTextChange = (text) => {
    handleFieldChange('source', text);
    if (sourceCoords) {
      setSourceCoords(null);
      invalidateCalculatedRoute();
    }
  };

  const handleDestinationTextChange = (text) => {
    handleFieldChange('destination', text);
    if (destinationCoords) {
      setDestinationCoords(null);
      invalidateCalculatedRoute();
    }
  };

  const handleSelectSourceLocation = (loc) => {
    handleFieldChange('source', loc.displayName);
    setSourceCoords({ latitude: loc.latitude, longitude: loc.longitude });
    invalidateCalculatedRoute();
  };

  const handleSelectDestinationLocation = (loc) => {
    handleFieldChange('destination', loc.displayName);
    setDestinationCoords({ latitude: loc.latitude, longitude: loc.longitude });
    invalidateCalculatedRoute();
  };

  const handleClearSourceCoords = () => {
    setSourceCoords(null);
    invalidateCalculatedRoute();
  };

  const handleClearDestinationCoords = () => {
    setDestinationCoords(null);
    invalidateCalculatedRoute();
  };

  const canCalculateRoute = Boolean(
    sourceCoords &&
      destinationCoords &&
      !isSubmitting &&
      !isNonDraftLocked &&
      !routeLoading
  );

  const handleCalculateRoute = async () => {
    if (!canCalculateRoute || routeInFlightRef.current) {
      return;
    }

    if (routeAbortRef.current) {
      routeAbortRef.current.abort();
    }

    const controller = new AbortController();
    routeAbortRef.current = controller;
    routeInFlightRef.current = true;
    setRouteLoading(true);
    setRouteError(null);

    try {
      const result = await calculateRoute(sourceCoords, destinationCoords, {
        signal: controller.signal
      });

      if (controller.signal.aborted || !result) {
        return;
      }

      const primary = {
        distanceKm: result.distanceKm,
        durationMinutes: result.durationMinutes,
        geometry: result.geometry,
        provider: result.provider || 'osrm'
      };
      const alternatives = Array.isArray(result.alternatives)
        ? result.alternatives.map((alt) => ({
            distanceKm: alt.distanceKm,
            durationMinutes: alt.durationMinutes,
            geometry: alt.geometry,
            provider: result.provider || 'osrm'
          }))
        : [];

      setRouteOptions([primary, ...alternatives]);
      setSelectedRouteIndex(0);
      setRouteProvider(result.provider || 'osrm');
      setFormData((prev) => ({
        ...prev,
        plannedDistance: String(primary.distanceKm)
      }));
      if (fieldErrors.plannedDistance) {
        setFieldErrors((prev) => {
          const next = { ...prev };
          delete next.plannedDistance;
          return next;
        });
      }
    } catch (err) {
      if (err?.code === 'ERR_CANCELED' || controller.signal.aborted) {
        return;
      }
      setRouteError(mapRouteError(err));
    } finally {
      routeInFlightRef.current = false;
      if (!controller.signal.aborted) {
        setRouteLoading(false);
      }
    }
  };

  const handleSelectRouteOption = (index) => {
    const chosen = routeOptions[index];
    if (!chosen) {
      return;
    }
    setSelectedRouteIndex(index);
    setFormData((prev) => ({
      ...prev,
      plannedDistance: String(chosen.distanceKm)
    }));
  };

  const selectedRoute = routeOptions[selectedRouteIndex] || null;

  const validateForm = () => {
    const errors = {};
    const trimmedSource = formData.source.trim();
    const trimmedDestination = formData.destination.trim();

    if (!trimmedSource) {
      errors.source = 'Source location is required.';
    } else if (trimmedSource.length > 200) {
      errors.source = 'Source location cannot exceed 200 characters.';
    }

    if (!trimmedDestination) {
      errors.destination = 'Destination location is required.';
    } else if (trimmedDestination.length > 200) {
      errors.destination = 'Destination location cannot exceed 200 characters.';
    }

    const weight = Number(formData.cargoWeight);
    if (formData.cargoWeight.trim() === '' || !Number.isFinite(weight) || weight <= 0) {
      errors.cargoWeight = 'Cargo weight must be a positive number greater than 0 kg.';
    }

    if (formData.plannedDistance.trim() !== '') {
      const distance = Number(formData.plannedDistance);
      if (!Number.isFinite(distance) || distance < 0) {
        errors.plannedDistance = 'Planned distance must be a valid non-negative number.';
      }
    }

    if (!formData.vehicle) {
      errors.vehicle = 'Please select an eligible vehicle.';
    } else if (
      selectedVehicle &&
      Number.isFinite(weight) &&
      weight > 0 &&
      selectedVehicle.maxLoadCapacity < weight
    ) {
      errors.vehicle = `Selected vehicle capacity (${selectedVehicle.maxLoadCapacity} kg) is less than cargo weight (${weight} kg).`;
    }

    if (!formData.driver) {
      errors.driver = 'Please select an eligible driver.';
    }

    return errors;
  };

  const handleSubmit = async (event) => {
    event.preventDefault();

    if (isSubmittingRef.current || isNonDraftLocked) {
      return;
    }

    const errors = validateForm();
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    isSubmittingRef.current = true;
    setIsSubmitting(true);
    setApiError(null);

    try {
      const payload = {
        source: formData.source,
        destination: formData.destination,
        cargoWeight: formData.cargoWeight,
        plannedDistance:
          formData.plannedDistance.trim() === '' ? 0 : formData.plannedDistance,
        vehicle: formData.vehicle,
        driver: formData.driver
      };

      if (sourceCoords && destinationCoords && selectedRoute) {
        payload.sourceCoordinates = sourceCoords;
        payload.destinationCoordinates = destinationCoords;
      } else if (isEditMode && initialTrip?.sourceCoordinates) {
        payload.sourceCoordinates = null;
        payload.destinationCoordinates = null;
      }

      const result = isEditMode
        ? await updateTrip(initialTrip._id, payload)
        : await createTrip(payload);

      onSuccess(result);
    } catch (err) {
      setApiError(mapTripApiError(err));
      if (err?.status === 409 || err?.status === 404) {
        setLookupRefreshNonce((prev) => prev + 1);
      }
    } finally {
      isSubmittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          handleRequestClose();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="trip-form-title"
        className="w-full max-w-5xl rounded-2xl bg-slate-900 border border-slate-800 shadow-2xl overflow-hidden max-h-[92vh] flex flex-col"
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between gap-4 shrink-0">
          <div>
            <div className="flex items-center gap-2.5">
              <h2 id="trip-form-title" className="text-base font-semibold text-white">
                {isEditMode ? 'Edit Draft Trip' : 'Create Trip Plan'}
              </h2>
              <StatusBadge
                status={isEditMode ? initialTrip.status : 'Draft'}
                text={isEditMode ? initialTrip.status : 'Draft'}
                size="xs"
              />
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              {isEditMode
                ? 'Update route, load, or eligible resource assignments for this Draft trip.'
                : 'Plan a Draft trip using eligible vehicles and drivers. Resources are not dispatched until confirmed.'}
            </p>
          </div>

          <button
            type="button"
            onClick={handleRequestClose}
            disabled={isSubmitting}
            aria-label="Close trip form"
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} noValidate className="p-6 space-y-5 overflow-y-auto">
          {isNonDraftLocked && (
            <div
              role="alert"
              className="flex items-start gap-2.5 p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-200 text-xs"
            >
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <span>
                This trip has status <strong>{initialTrip.status}</strong> and cannot be edited. Only Draft trips can be modified.
              </span>
            </div>
          )}

          {apiError && (
            <div
              role="alert"
              className="flex items-start gap-2.5 p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-200 text-xs leading-relaxed"
            >
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <span>{apiError}</span>
            </div>
          )}

          {/* Responsive Split Layout: Planning Controls (left) + Interactive Map & Route Summary (right) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 space-y-5">
              {/* Source & Destination Location Search */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <LocationSearch
                  id="trip-source"
                  label="Source Location"
                  required
                  value={formData.source}
                  selectedLocation={sourceCoords}
                  onChange={handleSourceTextChange}
                  onSelectLocation={handleSelectSourceLocation}
                  onClearSelection={handleClearSourceCoords}
                  placeholder="e.g., Ahmedabad Hub"
                  disabled={isSubmitting || isNonDraftLocked}
                  error={fieldErrors.source}
                  inputRef={firstInputRef}
                />

                <LocationSearch
                  id="trip-destination"
                  label="Destination Location"
                  required
                  value={formData.destination}
                  selectedLocation={destinationCoords}
                  onChange={handleDestinationTextChange}
                  onSelectLocation={handleSelectDestinationLocation}
                  onClearSelection={handleClearDestinationCoords}
                  placeholder="e.g., Mumbai Port"
                  disabled={isSubmitting || isNonDraftLocked}
                  error={fieldErrors.destination}
                />
              </div>

              {/* Calculate Route Action Bar */}
              <div className="rounded-xl bg-slate-950/60 border border-slate-800 p-3.5 space-y-2.5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="text-[11px] text-slate-400">
                    {sourceCoords && destinationCoords ? (
                      <span>Both locations pinned. Calculate road distance and duration via OSRM.</span>
                    ) : (
                      <span>Find and select both locations to enable road routing, or enter distance manually below.</span>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={handleCalculateRoute}
                    disabled={!canCalculateRoute}
                    className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-sky-600 hover:bg-sky-500 text-white shadow-sm shadow-sky-600/20 transition-colors disabled:opacity-45 disabled:cursor-not-allowed shrink-0"
                  >
                    {routeLoading ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Navigation className="w-3.5 h-3.5" />
                    )}
                    <span>{routeLoading ? 'Calculating...' : 'Calculate Route'}</span>
                  </button>
                </div>

                {routeError && (
                  <div
                    role="alert"
                    className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-[11px] text-rose-200"
                  >
                    <div className="flex items-start gap-1.5">
                      <AlertCircle className="w-3.5 h-3.5 text-rose-400 shrink-0 mt-0.5" />
                      <span>{routeError}</span>
                    </div>
                    {canCalculateRoute && (
                      <button
                        type="button"
                        onClick={handleCalculateRoute}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded bg-rose-500/20 hover:bg-rose-500/30 text-rose-100 shrink-0"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>Retry</span>
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Cargo Weight & Planned Distance */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="trip-cargo-weight" className="block text-xs font-medium text-slate-300 mb-1.5">
                    Cargo Weight (kg) <span className="text-rose-400">*</span>
                  </label>
                  <input
                    id="trip-cargo-weight"
                    type="number"
                    min="0.01"
                    step="any"
                    value={formData.cargoWeight}
                    onChange={(e) => handleFieldChange('cargoWeight', e.target.value)}
                    disabled={isSubmitting || isNonDraftLocked}
                    placeholder="e.g., 1200"
                    className={`w-full px-3.5 py-2 rounded-xl bg-slate-950/80 border text-xs font-mono text-white placeholder-slate-500 focus:outline-none focus:ring-2 ${
                      fieldErrors.cargoWeight
                        ? 'border-rose-500/60 focus:ring-rose-500/30'
                        : 'border-slate-800 focus:ring-sky-500/30 focus:border-sky-500'
                    }`}
                  />
                  {fieldErrors.cargoWeight && (
                    <p className="mt-1 text-[11px] text-rose-400">{fieldErrors.cargoWeight}</p>
                  )}
                </div>

                <div>
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <label htmlFor="trip-planned-distance" className="block text-xs font-medium text-slate-300">
                      Planned Distance (km) <span className="text-slate-500">(optional)</span>
                    </label>
                    {selectedRoute ? (
                      <span className="px-1.5 py-0.5 rounded bg-sky-500/15 border border-sky-500/30 text-[10px] font-medium text-sky-300">
                        OSRM Route
                      </span>
                    ) : formData.plannedDistance.trim() !== '' && Number(formData.plannedDistance) > 0 ? (
                      <span className="px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/30 text-[10px] font-medium text-amber-300">
                        Manual Estimate
                      </span>
                    ) : null}
                  </div>
                  <input
                    id="trip-planned-distance"
                    type="number"
                    min="0"
                    step="any"
                    value={formData.plannedDistance}
                    onChange={(e) => handleFieldChange('plannedDistance', e.target.value)}
                    disabled={isSubmitting || isNonDraftLocked}
                    placeholder="Calculated or manual km"
                    className={`w-full px-3.5 py-2 rounded-xl bg-slate-950/80 border text-xs font-mono text-white placeholder-slate-500 focus:outline-none focus:ring-2 ${
                      fieldErrors.plannedDistance
                        ? 'border-rose-500/60 focus:ring-rose-500/30'
                        : 'border-slate-800 focus:ring-sky-500/30 focus:border-sky-500'
                    }`}
                  />
                  {fieldErrors.plannedDistance && (
                    <p className="mt-1 text-[11px] text-rose-400">{fieldErrors.plannedDistance}</p>
                  )}
                </div>
              </div>

          {/* Eligible Vehicle Selector */}
          <div className="rounded-xl bg-slate-950/50 border border-slate-800 p-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <label htmlFor="trip-vehicle-select" className="flex items-center gap-2 text-xs font-semibold text-white">
                <Truck className="w-3.5 h-3.5 text-sky-400" />
                <span>Eligible Vehicle <span className="text-rose-400">*</span></span>
                {vehiclesLoading && <Loader2 className="w-3.5 h-3.5 animate-spin text-sky-400" />}
              </label>

              <div className="relative sm:w-56">
                <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={vehicleSearch}
                  onChange={(e) => setVehicleSearch(e.target.value)}
                  disabled={isSubmitting || isNonDraftLocked}
                  aria-label="Filter eligible vehicles"
                  placeholder="Filter by reg or model..."
                  className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-slate-900 border border-slate-800 text-[11px] text-white placeholder-slate-500 focus:outline-none focus:border-sky-500"
                />
              </div>
            </div>

            {vehicleConflictNote && (
              <div className="flex items-start gap-2 p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-200 text-[11px]">
                <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                <span>{vehicleConflictNote}</span>
              </div>
            )}

            {vehiclesError && (
              <p className="text-[11px] text-rose-400">{vehiclesError}</p>
            )}

            <select
              id="trip-vehicle-select"
              value={formData.vehicle}
              onChange={(e) => handleFieldChange('vehicle', e.target.value)}
              disabled={isSubmitting || isNonDraftLocked || vehiclesLoading}
              className={`w-full px-3.5 py-2 rounded-xl bg-slate-900 border text-xs text-slate-100 focus:outline-none focus:ring-2 ${
                fieldErrors.vehicle
                  ? 'border-rose-500/60 focus:ring-rose-500/30'
                  : 'border-slate-800 focus:ring-sky-500/30 focus:border-sky-500'
              }`}
            >
              <option value="">
                {vehiclesLoading
                  ? 'Loading eligible vehicles...'
                  : eligibleVehicles.length === 0
                    ? 'No eligible vehicles available'
                    : 'Select an eligible vehicle...'}
              </option>
              {eligibleVehicles.map((vehicle) => (
                <option key={vehicle._id} value={vehicle._id}>
                  {vehicle.registrationNumber} — {vehicle.model} ({vehicle.type}) · Max {vehicle.maxLoadCapacity.toLocaleString()} kg
                </option>
              ))}
            </select>

            {selectedVehicle && capacityMetrics && (
              <div
                className={`rounded-xl border p-3 space-y-2.5 text-[11px] ${
                  !capacityMetrics.hasValidMaxCapacity || capacityMetrics.isExceeded
                    ? 'bg-rose-500/10 border-rose-500/30 text-rose-200'
                    : 'bg-slate-900/90 border-slate-800 text-slate-300'
                }`}
              >
                {!capacityMetrics.hasValidMaxCapacity ? (
                  <p className="text-rose-300 font-medium">
                    Selected vehicle does not have a valid positive maximum load capacity configured.
                  </p>
                ) : (
                  <>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      <div>
                        <span className="text-slate-400 block">Max Capacity</span>
                        <span className="font-mono font-semibold text-white">
                          {capacityMetrics.maxCapacity.toLocaleString()} kg
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-400 block">Cargo Weight</span>
                        <span className="font-mono font-semibold text-white">
                          {capacityMetrics.enteredWeight !== null
                            ? `${capacityMetrics.enteredWeight.toLocaleString()} kg`
                            : '—'}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-400 block">Remaining</span>
                        <span
                          className={`font-mono font-semibold ${
                            capacityMetrics.isExceeded
                              ? 'text-rose-300'
                              : 'text-emerald-300'
                          }`}
                        >
                          {capacityMetrics.remainingCapacity.toLocaleString()} kg
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-400 block">Utilization</span>
                        <span
                          className={`font-mono font-semibold ${
                            capacityMetrics.isExceeded
                              ? 'text-rose-300'
                              : capacityMetrics.utilizationPercent > 85
                                ? 'text-amber-300'
                                : 'text-emerald-300'
                          }`}
                        >
                          {capacityMetrics.utilizationPercent}%
                        </span>
                      </div>
                    </div>

                    <div
                      role="progressbar"
                      aria-label="Vehicle cargo capacity utilization"
                      aria-valuenow={Math.min(100, Math.round(capacityMetrics.utilizationPercent))}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden"
                    >
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${
                          capacityMetrics.isExceeded
                            ? 'bg-rose-500'
                            : capacityMetrics.utilizationPercent > 85
                              ? 'bg-amber-500'
                              : 'bg-emerald-500'
                        }`}
                        style={{
                          width: `${Math.min(100, Math.max(0, capacityMetrics.utilizationPercent))}%`
                        }}
                      />
                    </div>

                    {capacityMetrics.isExceeded && (
                      <p className="text-rose-300 font-medium">
                        Cargo weight exceeds selected vehicle capacity by{' '}
                        {Math.abs(capacityMetrics.remainingCapacity).toLocaleString()} kg. Choose a larger vehicle or adjust cargo weight.
                      </p>
                    )}
                  </>
                )}
              </div>
            )}

            {fieldErrors.vehicle && (
              <p className="text-[11px] text-rose-400">{fieldErrors.vehicle}</p>
            )}
          </div>

          {/* Eligible Driver Selector */}
          <div className="rounded-xl bg-slate-950/50 border border-slate-800 p-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <label htmlFor="trip-driver-select" className="flex items-center gap-2 text-xs font-semibold text-white">
                <User className="w-3.5 h-3.5 text-sky-400" />
                <span>Eligible Driver <span className="text-rose-400">*</span></span>
                {driversLoading && <Loader2 className="w-3.5 h-3.5 animate-spin text-sky-400" />}
              </label>

              <div className="relative sm:w-56">
                <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={driverSearch}
                  onChange={(e) => setDriverSearch(e.target.value)}
                  disabled={isSubmitting || isNonDraftLocked}
                  aria-label="Filter eligible drivers"
                  placeholder="Filter by driver name..."
                  className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-slate-900 border border-slate-800 text-[11px] text-white placeholder-slate-500 focus:outline-none focus:border-sky-500"
                />
              </div>
            </div>

            {driverConflictNote && (
              <div className="flex items-start gap-2 p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-200 text-[11px]">
                <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                <span>{driverConflictNote}</span>
              </div>
            )}

            {driversError && (
              <p className="text-[11px] text-rose-400">{driversError}</p>
            )}

            <select
              id="trip-driver-select"
              value={formData.driver}
              onChange={(e) => handleFieldChange('driver', e.target.value)}
              disabled={isSubmitting || isNonDraftLocked || driversLoading}
              className={`w-full px-3.5 py-2 rounded-xl bg-slate-900 border text-xs text-slate-100 focus:outline-none focus:ring-2 ${
                fieldErrors.driver
                  ? 'border-rose-500/60 focus:ring-rose-500/30'
                  : 'border-slate-800 focus:ring-sky-500/30 focus:border-sky-500'
              }`}
            >
              <option value="">
                {driversLoading
                  ? 'Loading eligible drivers...'
                  : eligibleDrivers.length === 0
                    ? 'No eligible drivers available'
                    : 'Select an eligible driver...'}
              </option>
              {eligibleDrivers.map((driver) => {
                const scoreSuffix =
                  canViewSafetyScore && typeof driver.safetyScore === 'number'
                    ? ` · Safety ${driver.safetyScore}/100`
                    : '';
                return (
                  <option key={driver._id} value={driver._id}>
                    {driver.name} — {driver.licenseCategory} · Valid thru {formatExpiryDate(driver.licenseExpiryDate)}{scoreSuffix}
                  </option>
                );
              })}
            </select>

            {selectedDriver && (
              <p className="text-[11px] text-emerald-300/90">
                Licence Valid Through: <span className="font-medium">{formatExpiryDate(selectedDriver.licenseExpiryDate)}</span> ({selectedDriver.licenseCategory})
              </p>
            )}

            {fieldErrors.driver && (
              <p className="text-[11px] text-rose-400">{fieldErrors.driver}</p>
            )}
          </div>
            </div>

            {/* Right Column: Interactive Map & Route Summary */}
            <div className="lg:col-span-5 space-y-4">
              <RouteMap
                sourceLabel={formData.source || 'Source'}
                destinationLabel={formData.destination || 'Destination'}
                sourceCoordinates={sourceCoords}
                destinationCoordinates={destinationCoords}
                routes={routeOptions}
                selectedRouteIndex={selectedRouteIndex}
                onSelectRouteIndex={routeOptions.length > 1 ? handleSelectRouteOption : null}
                heightClass="h-64 sm:h-72 lg:h-80"
              />

              {selectedRoute ? (
                <div className="rounded-xl bg-slate-950/60 border border-slate-800 p-4 space-y-3 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      Calculated Route Summary
                    </span>
                    <span className="px-2 py-0.5 rounded bg-sky-500/15 border border-sky-500/30 text-[10px] font-medium uppercase text-sky-300">
                      {routeProvider || 'osrm'}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div className="rounded-lg bg-slate-900/80 border border-slate-800 p-2.5">
                      <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                        <RouteIcon className="w-3.5 h-3.5 text-sky-400" />
                        <span>Road Distance</span>
                      </div>
                      <p className="text-sm font-semibold font-mono text-white mt-1">
                        {selectedRoute.distanceKm.toLocaleString()} km
                      </p>
                    </div>

                    <div className="rounded-lg bg-slate-900/80 border border-slate-800 p-2.5">
                      <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                        <Clock className="w-3.5 h-3.5 text-sky-400" />
                        <span>Est. Duration</span>
                      </div>
                      <p className="text-sm font-semibold text-white mt-1">
                        {formatDurationMinutes(selectedRoute.durationMinutes)}
                      </p>
                    </div>
                  </div>

                  {routeOptions.length > 1 && (
                    <div className="space-y-1.5 pt-1">
                      <p className="text-[11px] font-medium text-slate-300">
                        Available Routes ({routeOptions.length})
                      </p>
                      <div className="space-y-1.5">
                        {routeOptions.map((option, idx) => {
                          const isSelected = idx === selectedRouteIndex;
                          return (
                            <button
                              key={`route-opt-${idx}-${option.distanceKm}`}
                              type="button"
                              onClick={() => handleSelectRouteOption(idx)}
                              disabled={isSubmitting || isNonDraftLocked}
                              className={`w-full text-left px-3 py-2 rounded-lg border text-[11px] flex items-center justify-between gap-2 transition-colors ${
                                isSelected
                                  ? 'bg-sky-500/15 border-sky-500/50 text-white'
                                  : 'bg-slate-900/60 border-slate-800 text-slate-300 hover:bg-slate-900'
                              }`}
                            >
                              <span className="font-medium">
                                {idx === 0 ? 'Primary Route' : `Alternative ${idx}`}
                              </span>
                              <span className="font-mono text-slate-200">
                                {option.distanceKm.toLocaleString()} km · {formatDurationMinutes(option.durationMinutes)}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <div className="flex items-start gap-2 pt-1 text-[11px] text-slate-400 leading-relaxed">
                    <Info className="w-3.5 h-3.5 text-slate-500 shrink-0 mt-0.5" />
                    <span>
                      Standard driving estimate only. Does not account for live traffic or commercial truck height, weight, or permit restrictions.
                    </span>
                  </div>
                </div>
              ) : (
                <div className="rounded-xl bg-slate-950/60 border border-slate-800 p-4 text-[11px] text-slate-400 leading-relaxed">
                  {formData.plannedDistance.trim() !== '' && Number(formData.plannedDistance) > 0 ? (
                    <p>
                      <span className="font-semibold text-amber-300">Manual planning mode:</span>{' '}
                      Distance ({Number(formData.plannedDistance).toLocaleString()} km) is entered manually without road route geometry or estimated duration.
                    </p>
                  ) : (
                    <p>
                      Pin source and destination locations and click <strong className="text-slate-200">Calculate Route</strong> to preview the road path, distance, and estimated driving duration.
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Discard Changes Inline Prompt */}
          {showDiscardConfirm && (
            <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-amber-200">
              <span>You have unsaved changes. Discard and close?</span>
              <div className="flex items-center gap-2 self-end sm:self-auto">
                <button
                  type="button"
                  onClick={() => setShowDiscardConfirm(false)}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700"
                >
                  Keep Editing
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white font-semibold"
                >
                  Discard
                </button>
              </div>
            </div>
          )}

          {/* Footer Buttons */}
          <div className="pt-2 flex items-center justify-end gap-3 border-t border-slate-800">
            <button
              type="button"
              onClick={handleRequestClose}
              disabled={isSubmitting}
              className="px-4 py-2 rounded-xl text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition-colors disabled:opacity-50"
            >
              Cancel
            </button>

            <button
              type="submit"
              disabled={isSubmitting || isNonDraftLocked || isCapacityInvalid}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold bg-sky-600 hover:bg-sky-500 text-white shadow-md shadow-sky-600/20 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isSubmitting ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : isEditMode ? (
                <Save className="w-3.5 h-3.5" />
              ) : (
                <Plus className="w-3.5 h-3.5" />
              )}
              <span>
                {isSubmitting
                  ? 'Saving...'
                  : isEditMode
                    ? 'Save Draft Changes'
                    : 'Save Draft Trip'}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
