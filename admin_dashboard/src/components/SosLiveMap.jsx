import React, { useEffect, useRef } from 'react';

export const SOS_TYPE_LABELS = {
  PHYSICAL_SAFETY: { label: 'Physical Threat', icon: '🚨' },
  FIRE: { label: 'Fire Outbreak', icon: '🔥' },
  MEDICAL: { label: 'Medical Emergency', icon: '🏥' },
  ACCIDENT: { label: 'Road Accident', icon: '🚗' },
  HARASSMENT: { label: 'Harassment / Stalking', icon: '⚠️' },
  OTHER: { label: 'Urgent Danger', icon: '🆘' }
};

export function formatSosTypeLabel(type) {
  return SOS_TYPE_LABELS[type] || { label: type || 'Emergency SOS', icon: '🚨' };
}

export function getSosCoordinates(alert) {
  if (!alert) return null;
  if (
    alert.preciseLocation?.isAvailable &&
    alert.preciseLocation?.latitude != null &&
    alert.preciseLocation?.longitude != null
  ) {
    return {
      lat: Number(alert.preciseLocation.latitude),
      lon: Number(alert.preciseLocation.longitude),
      isPrecise: true
    };
  }
  if (
    alert.approximateLocation?.latitude != null &&
    alert.approximateLocation?.longitude != null
  ) {
    return {
      lat: Number(alert.approximateLocation.latitude),
      lon: Number(alert.approximateLocation.longitude),
      isPrecise: false
    };
  }
  if (alert.latitude != null && alert.longitude != null) {
    return {
      lat: Number(alert.latitude),
      lon: Number(alert.longitude),
      isPrecise: !!alert.isPreciseLocation
    };
  }
  return null;
}

export default function SosLiveMap({
  sosAlerts = [],
  stations = [],
  cityCenter = null,
  focusedAlertId = null,
  onSelectAlert,
  heightClass = 'h-[440px]'
}) {
  const mapContainerRef = useRef(null);
  const mapInstanceRef = useRef(null);
  const markersLayerRef = useRef(null);
  const markerByIdRef = useRef({});
  const hasFittedRef = useRef(false);

  const firstSosCoords = sosAlerts.map(getSosCoordinates).find(Boolean);
  const initLat = cityCenter?.latitude ?? firstSosCoords?.lat ?? null;
  const initLon = cityCenter?.longitude ?? firstSosCoords?.lon ?? null;

  // Initialize Leaflet map once officer's city or an active SOS provides real coordinates
  useEffect(() => {
    const L = window.L;
    if (!L || !mapContainerRef.current || mapInstanceRef.current) return;
    if (initLat == null || initLon == null) return;

    const map = L.map(mapContainerRef.current, {
      center: [initLat, initLon],
      zoom: 13
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '© OpenStreetMap contributors'
    }).addTo(map);

    const layerGroup = L.layerGroup().addTo(map);
    mapInstanceRef.current = map;
    markersLayerRef.current = layerGroup;

    return () => {
      map.remove();
      mapInstanceRef.current = null;
      markersLayerRef.current = null;
      hasFittedRef.current = false;
    };
  }, [initLat, initLon]);

  // Re-center map when officer explicitly changes city and no SOS focus is active
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !cityCenter?.latitude || !cityCenter?.longitude || focusedAlertId) return;
    if (sosAlerts.length === 0) {
      map.setView([cityCenter.latitude, cityCenter.longitude], 13);
    }
  }, [cityCenter?.latitude, cityCenter?.longitude, focusedAlertId, sosAlerts.length]);

  // Re-render SOS pins (with permanent SOS symbol + SOS type label) and Police Stations
  useEffect(() => {
    const L = window.L;
    const map = mapInstanceRef.current;
    const layerGroup = markersLayerRef.current;
    if (!L || !map || !layerGroup) return;

    layerGroup.clearLayers();
    markerByIdRef.current = {};

    const bounds = [];

    // Police stations nearby (reference blue pins)
    stations.forEach((st) => {
      if (st.latitude == null || st.longitude == null) return;
      const stationIcon = L.divIcon({
        className: 'custom-ps-pin',
        html: `<div style="background:#1E40AF;color:#fff;width:26px;height:26px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:13px;border:2px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,0.45);" title="${st.name}">👮</div>`,
        iconSize: [26, 26],
        iconAnchor: [13, 13]
      });
      L.marker([st.latitude, st.longitude], { icon: stationIcon })
        .addTo(layerGroup)
        .bindPopup(
          `<div style="font-family:sans-serif;min-width:180px;">
            <strong style="color:#1E3A8A;">👮 ${st.name}</strong><br/>
            <span style="font-size:11px;color:#475569;">${st.address || st.city || ''}</span><br/>
            <span style="font-size:11px;color:#059669;">📞 ${st.phone || '112'}</span>
          </div>`
        );
    });

    // Active & historical SOS Alerts with visible SOS symbol + SOS type label
    sosAlerts.forEach((s) => {
      const coords = getSosCoordinates(s);
      if (!coords) return;

      const isActive = ['ACTIVE', 'RESPONDER_ACKNOWLEDGED', 'ASSISTANCE_IN_PROGRESS'].includes(
        s.status
      );
      const typeInfo = formatSosTypeLabel(s.emergencyType);
      bounds.push([coords.lat, coords.lon]);

      if (isActive) {
        L.circle([coords.lat, coords.lon], {
          color: '#EF4444',
          fillColor: '#EF4444',
          fillOpacity: 0.18,
          weight: 2,
          radius: coords.isPrecise ? 140 : 450
        }).addTo(layerGroup);
      }

      const sosIcon = L.divIcon({
        className: 'custom-sos-pin-labeled',
        html: `
          <div style="display:flex;flex-direction:column;align-items:center;transform:translate(-50%,-50%);cursor:pointer;">
            <div style="background:${isActive ? '#DC2626' : '#475569'};color:#FFFFFF;font-size:11px;font-weight:800;padding:2px 8px;border-radius:999px;border:1.5px solid #FFFFFF;white-space:nowrap;box-shadow:0 2px 8px rgba(0,0,0,0.5);margin-bottom:3px;letter-spacing:0.2px;">
              SOS • ${typeInfo.icon} ${typeInfo.label}
            </div>
            <div style="background:${isActive ? '#DC2626' : '#64748B'};color:#fff;width:36px;height:36px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:18px;border:2.5px solid #fff;box-shadow:0 0 ${isActive ? '18px #EF4444' : '4px rgba(0,0,0,0.4)'};">
              🚨
            </div>
          </div>
        `,
        iconSize: [0, 0],
        iconAnchor: [0, 0]
      });

      const senderName = s.sender?.fullName || 'SafeCircle Citizen';
      const localityLabel = s.locality?.name || s.approximateLocation?.address || 'City Area';
      const navUrl = `https://www.google.com/maps/dir/?api=1&destination=${coords.lat},${coords.lon}`;

      const popupHtml = `
        <div style="font-family:sans-serif;min-width:220px;">
          <div style="font-weight:800;color:${isActive ? '#DC2626' : '#334155'};font-size:13px;">
            🚨 SOS • ${typeInfo.label} (${s.status})
          </div>
          <div style="font-size:12px;margin-top:4px;color:#0F172A;line-height:1.45;">
            <strong>Citizen:</strong> ${senderName}<br/>
            <strong>Locality:</strong> ${localityLabel}<br/>
            <strong>GPS:</strong> ${coords.lat.toFixed(5)}°N, ${coords.lon.toFixed(5)}°E (${coords.isPrecise ? 'Exact GPS' : 'Approx'})<br/>
            <strong>Responders:</strong> ${s.responders?.length || 0} • ${new Date(s.createdAt).toLocaleTimeString()}
          </div>
          <div style="margin-top:8px;">
            <a href="${navUrl}" target="_blank" rel="noreferrer"
              style="display:inline-block;background:#2563EB;color:#fff;padding:4px 10px;border-radius:4px;text-decoration:none;font-size:11px;font-weight:700;">
              🗺️ Navigate to SOS
            </a>
          </div>
        </div>
      `;

      const marker = L.marker([coords.lat, coords.lon], { icon: sosIcon })
        .addTo(layerGroup)
        .bindPopup(popupHtml);

      marker.on('click', () => {
        if (onSelectAlert) onSelectAlert(s._id);
      });

      markerByIdRef.current[s._id] = { marker, coords };
    });

    if (focusedAlertId && markerByIdRef.current[focusedAlertId]) {
      const target = markerByIdRef.current[focusedAlertId];
      map.flyTo([target.coords.lat, target.coords.lon], 15, { duration: 0.7 });
      setTimeout(() => target.marker.openPopup(), 400);
    } else if (!hasFittedRef.current && bounds.length > 0) {
      hasFittedRef.current = true;
      if (bounds.length === 1) {
        map.setView(bounds[0], 14);
      } else {
        map.fitBounds(bounds, { padding: [50, 50], maxZoom: 14 });
      }
    }
  }, [sosAlerts, stations, focusedAlertId, onSelectAlert]);

  return (
    <div className={`relative w-full ${heightClass} rounded-xl overflow-hidden border border-slate-800 bg-slate-950`}>
      <div ref={mapContainerRef} className="w-full h-full z-0" />
      {initLat == null && (
        <div className="absolute inset-0 z-[300] flex items-center justify-center bg-slate-950/90 text-slate-300 text-xs">
          Acquiring command jurisdiction coordinates... Click "🎯 My City GPS" or select a locality.
        </div>
      )}
      <div className="absolute top-3 right-3 z-[400] bg-slate-900/90 border border-slate-700 text-slate-200 text-[11px] px-3 py-1.5 rounded-lg shadow flex items-center gap-2">
        <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
        <span>City Map: <strong>{cityCenter?.name || 'Live Watch'}</strong></span>
      </div>
      {sosAlerts.length === 0 && (
        <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-[400] bg-slate-900/90 border border-slate-700 text-slate-300 text-xs px-3 py-1.5 rounded-full shadow">
          City clear — Live SOS pins appear automatically when triggered
        </div>
      )}
    </div>
  );
}
