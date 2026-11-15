import { useState, useRef, useEffect } from 'react';
import {
  Search,
  MapPin,
  Loader2,
  X,
  AlertCircle,
  CheckCircle2,
  RotateCcw
} from 'lucide-react';
import { searchLocations } from '../../services/routingService.js';

const mapGeocodeError = (err) => {
  if (!err) {
    return null;
  }
  if (err.status === 401 || err.status === 403) {
    return 'You are not authorized to search locations.';
  }
  if (err.status === 429) {
    return 'Location search rate limit reached. Please wait a moment and retry.';
  }
  if (err.status === 504) {
    return 'Location search timed out. Please retry or enter the location manually.';
  }
  if (err.isNetworkError || err.status === 0 || err.status >= 500) {
    return 'Location search service is temporarily unavailable. You can still enter the location manually.';
  }
  return err.message || 'Unable to search locations. Please try again.';
};

const formatSecondaryLocation = (loc) => {
  return [loc?.city, loc?.state, loc?.country].filter(Boolean).join(', ');
};

/**
 * Reusable controlled location search input with explicit user-triggered Nominatim lookup.
 * Never triggers provider requests on every keystroke.
 */
export const LocationSearch = ({
  id,
  label,
  required = false,
  value,
  selectedLocation = null,
  onChange,
  onSelectLocation,
  onClearSelection,
  placeholder = 'Enter city, hub, or address...',
  disabled = false,
  error = null,
  inputRef = null
}) => {
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState([]);
  const [hasSearched, setHasSearched] = useState(false);
  const [searchError, setSearchError] = useState(null);

  const reqSeqRef = useRef(0);
  const abortControllerRef = useRef(null);
  const inFlightRef = useRef(false);

  useEffect(() => {
    return () => {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
    };
  }, []);

  const handleSearch = async () => {
    const trimmed = typeof value === 'string' ? value.trim() : '';
    if (disabled || inFlightRef.current) {
      return;
    }

    if (trimmed.length < 2) {
      setSearchError('Enter at least 2 characters before searching.');
      setResults([]);
      setHasSearched(false);
      return;
    }

    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }

    const controller = new AbortController();
    abortControllerRef.current = controller;
    const seq = ++reqSeqRef.current;

    inFlightRef.current = true;
    setSearching(true);
    setSearchError(null);

    try {
      const response = await searchLocations(trimmed, {
        limit: 5,
        signal: controller.signal
      });

      if (seq !== reqSeqRef.current || controller.signal.aborted) {
        return;
      }

      setResults(response.locations);
      setHasSearched(true);
    } catch (err) {
      if (err?.code === 'ERR_CANCELED' || controller.signal.aborted) {
        return;
      }
      if (seq !== reqSeqRef.current) {
        return;
      }
      setSearchError(mapGeocodeError(err));
      setResults([]);
      setHasSearched(false);
    } finally {
      if (seq === reqSeqRef.current) {
        inFlightRef.current = false;
        if (!controller.signal.aborted) {
          setSearching(false);
        }
      }
    }
  };

  const handleInputKeyDown = (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      handleSearch();
    }
  };

  const handleSelect = (loc) => {
    setResults([]);
    setHasSearched(false);
    setSearchError(null);
    onSelectLocation(loc);
  };

  const handleClear = () => {
    setResults([]);
    setHasSearched(false);
    setSearchError(null);
    onClearSelection();
  };

  const hasSelectedCoords =
    selectedLocation &&
    typeof selectedLocation.latitude === 'number' &&
    typeof selectedLocation.longitude === 'number';

  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-xs font-medium text-slate-300">
        {label} {required && <span className="text-rose-400">*</span>}
      </label>

      <div className="flex items-stretch gap-2">
        <div className="relative flex-1">
          <input
            ref={inputRef}
            id={id}
            type="text"
            value={value}
            onChange={(e) => {
              if (searchError) {
                setSearchError(null);
              }
              if (hasSearched) {
                setHasSearched(false);
              }
              onChange(e.target.value);
            }}
            onKeyDown={handleInputKeyDown}
            disabled={disabled}
            maxLength={200}
            placeholder={placeholder}
            className={`w-full px-3.5 py-2 rounded-xl bg-slate-950/80 border text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-2 ${
              error
                ? 'border-rose-500/60 focus:ring-rose-500/30'
                : 'border-slate-800 focus:ring-sky-500/30 focus:border-sky-500'
            }`}
          />
        </div>

        <button
          type="button"
          onClick={handleSearch}
          disabled={disabled || searching}
          aria-label={`Search ${label}`}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed shrink-0"
        >
          {searching ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin text-sky-400" />
          ) : (
            <Search className="w-3.5 h-3.5 text-sky-400" />
          )}
          <span>{searching ? 'Searching' : 'Find'}</span>
        </button>
      </div>

      {error && <p className="text-[11px] text-rose-400">{error}</p>}

      {hasSelectedCoords && (
        <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/25 text-[11px] text-emerald-200">
          <div className="flex items-center gap-1.5 min-w-0">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span className="truncate">
              Pinned ({selectedLocation.latitude.toFixed(4)}, {selectedLocation.longitude.toFixed(4)})
            </span>
          </div>
          {!disabled && (
            <button
              type="button"
              onClick={handleClear}
              aria-label={`Clear selected ${label} coordinates`}
              className="inline-flex items-center gap-1 text-slate-300 hover:text-white shrink-0"
            >
              <X className="w-3 h-3" />
              <span>Clear</span>
            </button>
          )}
        </div>
      )}

      {searchError && (
        <div
          role="alert"
          className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-[11px] text-rose-200"
        >
          <div className="flex items-start gap-1.5">
            <AlertCircle className="w-3.5 h-3.5 text-rose-400 shrink-0 mt-0.5" />
            <span>{searchError}</span>
          </div>
          <button
            type="button"
            onClick={handleSearch}
            disabled={disabled || searching}
            className="inline-flex items-center gap-1 px-2 py-1 rounded bg-rose-500/20 hover:bg-rose-500/30 text-rose-100 shrink-0"
          >
            <RotateCcw className="w-3 h-3" />
            <span>Retry</span>
          </button>
        </div>
      )}

      {hasSearched && results.length === 0 && !searchError && (
        <div className="p-2.5 rounded-lg bg-slate-950/70 border border-slate-800 text-[11px] text-slate-400">
          No matching locations found. Try a broader city/region name or continue with manual entry.
        </div>
      )}

      {results.length > 0 && (
        <ul
          role="listbox"
          aria-label={`${label} search results`}
          className="rounded-xl bg-slate-950 border border-slate-800 divide-y divide-slate-800/80 max-h-48 overflow-y-auto shadow-lg"
        >
          {results.map((loc, idx) => {
            const secondary = formatSecondaryLocation(loc);
            return (
              <li key={loc.providerPlaceId || `${loc.latitude}-${loc.longitude}-${idx}`}>
                <button
                  type="button"
                  onClick={() => handleSelect(loc)}
                  className="w-full text-left px-3 py-2 hover:bg-slate-900 transition-colors flex items-start gap-2"
                >
                  <MapPin className="w-3.5 h-3.5 text-sky-400 shrink-0 mt-0.5" />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs text-slate-100 font-medium truncate">
                      {loc.displayName}
                    </p>
                    <p className="text-[11px] text-slate-400 flex items-center justify-between gap-2 mt-0.5">
                      <span className="truncate">{secondary || 'Coordinates verified'}</span>
                      <span className="font-mono text-[10px] text-slate-500 shrink-0">
                        {loc.latitude.toFixed(4)}, {loc.longitude.toFixed(4)}
                      </span>
                    </p>
                  </div>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};
