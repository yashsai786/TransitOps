import { useEffect, useMemo, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  MapContainer,
  TileLayer,
  Marker,
  Popup,
  Polyline,
  useMap
} from 'react-leaflet';
import { AlertTriangle, Map as MapIcon } from 'lucide-react';

const DEFAULT_TILE_URL = 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';
const DEFAULT_ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
const DEFAULT_CENTER = [22.9734, 78.6569];
const DEFAULT_ZOOM = 4;

const createEndpointIcon = (variant) => {
  const isSource = variant === 'source';
  const fill = isSource ? '#10b981' : '#f43f5e';
  const ring = isSource ? 'rgba(16, 185, 129, 0.28)' : 'rgba(244, 63, 94, 0.28)';

  return L.divIcon({
    className: 'transitops-map-pin',
    html: `<div style="width:18px;height:18px;border-radius:9999px;background:${fill};border:3px solid #ffffff;box-shadow:0 0 0 4px ${ring},0 2px 6px rgba(0,0,0,0.45);"></div>`,
    iconSize: [18, 18],
    iconAnchor: [9, 9],
    popupAnchor: [0, -10]
  });
};

const SOURCE_ICON = createEndpointIcon('source');
const DESTINATION_ICON = createEndpointIcon('destination');

/**
 * Convert a GeoJSON Point ({ type: 'Point', coordinates: [lng, lat] }) or { latitude, longitude }
 * into Leaflet's [latitude, longitude] tuple.
 */
export const toLeafletPoint = (point) => {
  if (!point) {
    return null;
  }

  if (
    point.type === 'Point' &&
    Array.isArray(point.coordinates) &&
    point.coordinates.length === 2
  ) {
    const [lng, lat] = point.coordinates;
    if (Number.isFinite(lat) && Number.isFinite(lng)) {
      return [lat, lng];
    }
  }

  if (
    typeof point.latitude === 'number' &&
    Number.isFinite(point.latitude) &&
    typeof point.longitude === 'number' &&
    Number.isFinite(point.longitude)
  ) {
    return [point.latitude, point.longitude];
  }

  return null;
};

/**
 * Convert a GeoJSON LineString ({ type: 'LineString', coordinates: [[lng, lat], ...] })
 * into Leaflet's [[lat, lng], ...] array.
 */
export const toLeafletPolyline = (geometry) => {
  if (
    !geometry ||
    geometry.type !== 'LineString' ||
    !Array.isArray(geometry.coordinates)
  ) {
    return [];
  }

  return geometry.coordinates
    .filter(
      (pair) =>
        Array.isArray(pair) &&
        pair.length >= 2 &&
        Number.isFinite(pair[0]) &&
        Number.isFinite(pair[1])
    )
    .map(([lng, lat]) => [lat, lng]);
};

const MapViewportController = ({ sourceLatLng, destinationLatLng, activePolyline }) => {
  const map = useMap();

  useEffect(() => {
    const frameId = requestAnimationFrame(() => {
      map.invalidateSize({ animate: false });
    });
    return () => cancelAnimationFrame(frameId);
  }, [map]);

  useEffect(() => {
    const points = [];
    if (sourceLatLng) {
      points.push(sourceLatLng);
    }
    if (destinationLatLng) {
      points.push(destinationLatLng);
    }
    if (Array.isArray(activePolyline) && activePolyline.length > 0) {
      points.push(...activePolyline);
    }

    if (points.length >= 2) {
      const bounds = L.latLngBounds(points);
      if (bounds.isValid()) {
        map.fitBounds(bounds, {
          padding: [36, 36],
          maxZoom: 14,
          animate: false
        });
      }
    } else if (points.length === 1) {
      map.setView(points[0], 11, { animate: false });
    }
  }, [map, sourceLatLng, destinationLatLng, activePolyline]);

  return null;
};

/**
 * Reusable interactive Leaflet map displaying source/destination markers and GeoJSON route polylines.
 */
export const RouteMap = ({
  sourceLabel = 'Source',
  destinationLabel = 'Destination',
  sourceCoordinates = null,
  destinationCoordinates = null,
  routes = [],
  selectedRouteIndex = 0,
  onSelectRouteIndex = null,
  heightClass = 'h-64 sm:h-80'
}) => {
  const [tileError, setTileError] = useState(false);

  const tileUrl = import.meta.env.VITE_MAP_TILE_URL?.trim() || DEFAULT_TILE_URL;
  const tileAttribution =
    import.meta.env.VITE_MAP_ATTRIBUTION?.trim() || DEFAULT_ATTRIBUTION;

  const sourceLatLng = useMemo(
    () => toLeafletPoint(sourceCoordinates),
    [sourceCoordinates]
  );
  const destinationLatLng = useMemo(
    () => toLeafletPoint(destinationCoordinates),
    [destinationCoordinates]
  );

  const convertedRoutes = useMemo(() => {
    if (!Array.isArray(routes)) {
      return [];
    }
    return routes
      .map((route, index) => ({
        index,
        positions: toLeafletPolyline(route?.geometry)
      }))
      .filter((entry) => entry.positions.length >= 2);
  }, [routes]);

  const activeRoute = convertedRoutes.find((r) => r.index === selectedRouteIndex) || convertedRoutes[0] || null;
  const hasAnySpatialData = Boolean(sourceLatLng || destinationLatLng || convertedRoutes.length > 0);

  return (
    <div
      className={`relative w-full ${heightClass} rounded-xl overflow-hidden border border-slate-800 bg-slate-950`}
    >
      {!hasAnySpatialData && (
        <div className="absolute inset-0 z-[400] flex flex-col items-center justify-center p-6 text-center bg-slate-950/85 pointer-events-none">
          <MapIcon className="w-7 h-7 text-slate-500 mb-2" />
          <p className="text-xs font-medium text-slate-300">
            Route map preview
          </p>
          <p className="text-[11px] text-slate-500 mt-1 max-w-xs">
            Search and select source and destination locations, then calculate the road route to preview it here.
          </p>
        </div>
      )}

      {tileError && (
        <div
          role="status"
          className="absolute top-2.5 left-12 right-2.5 z-[500] flex items-center gap-2 px-3 py-2 rounded-lg bg-amber-950/90 border border-amber-500/40 text-amber-200 text-[11px]"
        >
          <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          <span>Map tiles failed to load. Coordinates and route metrics remain usable.</span>
        </div>
      )}

      <MapContainer
        center={sourceLatLng || destinationLatLng || DEFAULT_CENTER}
        zoom={hasAnySpatialData ? 10 : DEFAULT_ZOOM}
        scrollWheelZoom={true}
        zoomControl={true}
        className="w-full h-full z-0"
      >
        <TileLayer
          url={tileUrl}
          attribution={tileAttribution}
          eventHandlers={{
            tileerror: () => setTileError(true),
            load: () => setTileError(false)
          }}
        />

        <MapViewportController
          sourceLatLng={sourceLatLng}
          destinationLatLng={destinationLatLng}
          activePolyline={activeRoute?.positions || null}
        />

        {/* Non-selected alternative routes */}
        {convertedRoutes
          .filter((entry) => entry.index !== selectedRouteIndex)
          .map((entry) => (
            <Polyline
              key={`alt-route-${entry.index}`}
              positions={entry.positions}
              pathOptions={{
                color: '#64748b',
                weight: 4,
                opacity: 0.7,
                dashArray: '6 6'
              }}
              eventHandlers={
                typeof onSelectRouteIndex === 'function'
                  ? { click: () => onSelectRouteIndex(entry.index) }
                  : undefined
              }
            />
          ))}

        {/* Selected primary route */}
        {activeRoute && (
          <Polyline
            positions={activeRoute.positions}
            pathOptions={{
              color: '#0ea5e9',
              weight: 5,
              opacity: 0.95
            }}
          />
        )}

        {sourceLatLng && (
          <Marker position={sourceLatLng} icon={SOURCE_ICON}>
            <Popup>
              <div className="text-xs">
                <p className="font-semibold text-slate-900">Source</p>
                <p className="text-slate-700 mt-0.5">{sourceLabel}</p>
              </div>
            </Popup>
          </Marker>
        )}

        {destinationLatLng && (
          <Marker position={destinationLatLng} icon={DESTINATION_ICON}>
            <Popup>
              <div className="text-xs">
                <p className="font-semibold text-slate-900">Destination</p>
                <p className="text-slate-700 mt-0.5">{destinationLabel}</p>
              </div>
            </Popup>
          </Marker>
        )}
      </MapContainer>
    </div>
  );
};
