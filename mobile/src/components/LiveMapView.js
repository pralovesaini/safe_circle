import React, { useState, useEffect, useMemo } from 'react';
import {
  StyleSheet,
  View,
  Text,
  TouchableOpacity,
  Linking,
  ScrollView,
  ActivityIndicator
} from 'react-native';
import { useTheme } from '../theme/ThemeContext.js';
import { AppCard } from './AppCard.js';
import { AppButton } from './AppButton.js';

export const LiveMapView = ({
  userLocation,
  focusLocation = null,
  policeStations = [],
  places = [],
  nearbyUsers = [],
  activeSosMarkers = [],
  isSharingLocation = false,
  isLoadingPlaces = false,
  placesError = null,
  activeFilter: controlledFilter,
  onFilterChange,
  onToggleSharing,
  onRefresh,
  onRecenterGps,
  onSearchArea,
  onSelectSos
}) => {
  const { colors, typography } = useTheme();

  // Combine & deduplicate facilities by category + rounded coordinates
  const allFacilities = useMemo(() => {
    const merged = [...places];
    for (const ps of policeStations) {
      merged.push({ ...ps, category: ps.category || 'POLICE' });
    }
    const seen = new Set();
    const unique = [];
    for (const item of merged) {
      if (!item || item.latitude === undefined || item.longitude === undefined) continue;
      const key = `${item.category}_${Number(item.latitude).toFixed(4)}_${Number(item.longitude).toFixed(4)}`;
      if (!seen.has(key)) {
        seen.add(key);
        unique.push(item);
      }
    }
    return unique;
  }, [places, policeStations]);

  const [internalFilter, setInternalFilter] = useState('ALL');
  const activeFilter = controlledFilter !== undefined ? controlledFilter : internalFilter;
  const handleFilterSelect = (key) => {
    setInternalFilter(key);
    if (onFilterChange) onFilterChange(key);
  };
  const [selectedPlace, setSelectedPlace] = useState(null);
  const [viewMode, setViewMode] = useState('MAP'); // 'MAP' or 'RADAR'
  const [pannedCenter, setPannedCenter] = useState(null);

  const hasCoords = userLocation?.latitude != null && userLocation?.longitude != null;
  const centerLat = hasCoords ? Number(userLocation.latitude) : null;
  const centerLon = hasCoords ? Number(userLocation.longitude) : null;
  const focusLat = focusLocation?.latitude ?? centerLat;
  const focusLon = focusLocation?.longitude ?? centerLon;

  const showSos = activeFilter === 'ALL' || activeFilter === 'SOS';
  const showUsers = activeFilter === 'ALL' || activeFilter === 'USERS';

  const filterPlaces = useMemo(() => {
    return allFacilities.filter((p) => {
      if (activeFilter === 'ALL') return true;
      if (activeFilter === 'SOS' || activeFilter === 'USERS') return false;
      return p.category === activeFilter;
    });
  }, [allFacilities, activeFilter]);

  // Listen for marker selection or map pan messages from the Leaflet iframe
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleMessage = (event) => {
      try {
        const msg = typeof event.data === 'string' ? JSON.parse(event.data) : event.data;
        if (!msg || typeof msg !== 'object') return;
        if (msg.type === 'SELECT_PLACE' && msg.id) {
          const found = allFacilities.find((p) => (p.id || p.stationId || p._id) === msg.id);
          if (found) setSelectedPlace(found);
        } else if (msg.type === 'MAP_MOVED' && msg.lat && msg.lon) {
          setPannedCenter({ latitude: msg.lat, longitude: msg.lon, radiusKm: msg.radiusKm || 20 });
        }
      } catch (e) {}
    };
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [allFacilities]);

  const getPinInfo = (category) => {
    switch (category) {
      case 'HOSPITAL':
        return { emoji: '🏥', bg: '#059669', label: 'Hospital / Medical' };
      case 'FIRE':
        return { emoji: '🚒', bg: '#D97706', label: 'Fire Station' };
      case 'EMERGENCY':
        return { emoji: '🆘', bg: '#E11D48', label: 'Emergency Care' };
      default:
        return { emoji: '👮', bg: '#1E40AF', label: 'Police Station' };
    }
  };

  const generateLeafletHtml = () => {
    const activeStations = filterPlaces;
    const activeSos = showSos ? activeSosMarkers : [];
    const activeUsers = showUsers ? nearbyUsers : [];

    const stationsJson = JSON.stringify(
      activeStations.map((ps) => ({
        id: ps.id || ps.stationId || ps._id,
        name: ps.name,
        category: ps.category || 'POLICE',
        lat: ps.latitude,
        lon: ps.longitude,
        address: ps.address || '',
        phone: ps.phone || ps.emergencyHelpline || '112',
        distanceKm: ps.distanceKm,
        directionsUrl:
          ps.directionsUrl ||
          `https://www.google.com/maps/dir/?api=1&destination=${ps.latitude},${ps.longitude}`
      }))
    );

    const sosJson = JSON.stringify(
      activeSos.map((sos) => {
        const lat = sos.latitude ?? sos.approximateLatitude;
        const lon = sos.longitude ?? sos.approximateLongitude;
        return {
          id: sos.id || sos._id,
          type: sos.emergencyType,
          lat,
          lon,
          status: sos.status,
          responders: sos.responderCount ?? sos.responders?.length ?? 0,
          senderName: sos.senderName || sos.sender?.fullName || '',
          isPrecise: !!sos.isPreciseLocation,
          address: sos.address || sos.localityName || '',
          directionsUrl: sos.directionsUrl || `https://www.google.com/maps/dir/?api=1&destination=${lat},${lon}`
        };
      })
    );

    const usersJson = JSON.stringify(
      activeUsers.map((u) => ({
        name: u.displayName,
        lat: u.approximateLatitude,
        lon: u.approximateLongitude,
        distance: u.distanceMeters,
        isVerified: u.isVerifiedResponder
      }))
    );

    return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
  <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
  <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
  <style>
    body, html, #map { margin: 0; padding: 0; width: 100%; height: 100%; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; }
    .user-marker {
      background: rgba(37, 99, 235, 0.25);
      border-radius: 50%;
      width: 28px;
      height: 28px;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .user-dot {
      width: 14px;
      height: 14px;
      background: #2563EB;
      border-radius: 50%;
      border: 2.5px solid white;
      box-shadow: 0 0 8px #2563EB;
    }
    .sos-marker {
      background: #DC2626;
      color: white;
      border-radius: 50%;
      width: 34px;
      height: 34px;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 18px;
      border: 2px solid white;
      box-shadow: 0 0 12px #DC2626;
    }
    .helper-marker {
      background: #059669;
      color: white;
      border-radius: 50%;
      width: 28px;
      height: 28px;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 14px;
      border: 2px solid white;
    }
    .popup-title { font-weight: 700; color: #0F172A; font-size: 13px; margin-bottom: 4px; }
    .popup-desc { font-size: 11px; color: #475569; margin-bottom: 6px; line-height: 1.35; }
    .popup-btn { display: inline-block; padding: 4px 10px; background: #2563EB; color: white; border-radius: 4px; text-decoration: none; font-size: 11px; font-weight: 600; margin-top: 4px; }
    .popup-call { display: inline-block; padding: 4px 10px; background: #059669; color: white; border-radius: 4px; text-decoration: none; font-size: 11px; font-weight: 600; margin-top: 4px; margin-right: 4px; }
  </style>
</head>
<body>
  <div id="map"></div>
  <script>
    var centerLat = ${centerLat};
    var centerLon = ${centerLon};
    var focusLat = ${focusLat};
    var focusLon = ${focusLon};
    var hasCustomFocus = ${focusLocation ? 'true' : 'false'};
    var stations = ${stationsJson};
    var sosAlerts = ${sosJson};
    var helpers = ${usersJson};

    var map = L.map('map').setView([focusLat, focusLon], hasCustomFocus ? 16 : 14);

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '© OpenStreetMap'
    }).addTo(map);

    // 500m Safe Radius Circle
    L.circle([centerLat, centerLon], {
      color: '#2563EB',
      fillColor: '#2563EB',
      fillOpacity: 0.1,
      weight: 2,
      radius: 500
    }).addTo(map);

    // User Location Marker
    var userIcon = L.divIcon({
      className: 'custom-icon',
      html: '<div class="user-marker" title="Your Location"><div class="user-dot"></div></div>',
      iconSize: [28, 28],
      iconAnchor: [14, 14]
    });
    L.marker([centerLat, centerLon], { icon: userIcon }).addTo(map)
      .bindPopup('<div class="popup-title">📍 Your Current Location</div><div class="popup-desc">500m Safety Perimeter Center</div>');

    var bounds = [[centerLat, centerLon]];

    // Facilities & Emergency Markers
    stations.forEach(function(ps) {
      if (!ps.lat || !ps.lon) return;
      if (ps.distanceKm === null || ps.distanceKm <= 35) {
        bounds.push([ps.lat, ps.lon]);
      }

      var emoji = '👮';
      var markerBg = '#1E40AF';
      if (ps.category === 'HOSPITAL') {
        emoji = '🏥';
        markerBg = '#059669';
      } else if (ps.category === 'FIRE') {
        emoji = '🚒';
        markerBg = '#D97706';
      } else if (ps.category === 'EMERGENCY') {
        emoji = '🆘';
        markerBg = '#E11D48';
      }

      var stationIcon = L.divIcon({
        className: 'custom-icon',
        html: '<div style="background:' + markerBg + ';color:white;border-radius:50%;width:32px;height:32px;display:flex;align-items:center;justify-content:center;font-size:16px;border:2px solid white;box-shadow:0 2px 6px rgba(0,0,0,0.35);cursor:pointer;" title="' + ps.name.replace(/"/g, '&quot;') + '">' + emoji + '</div>',
        iconSize: [32, 32],
        iconAnchor: [16, 16]
      });

      var popupHtml = '<div class="popup-title">' + emoji + ' ' + ps.name + '</div>' +
        '<div class="popup-desc">' + (ps.address || '') + '<br>' +
        (ps.distanceKm !== null && ps.distanceKm !== undefined ? '<b>📍 ' + ps.distanceKm + ' km away</b>' : '') + '</div>' +
        '<a class="popup-call" href="tel:' + (ps.phone || '112') + '">📞 Call (' + (ps.phone || '112') + ')</a>' +
        '<a class="popup-btn" target="_blank" href="' + ps.directionsUrl + '">🗺️ Directions</a>';

      var marker = L.marker([ps.lat, ps.lon], { icon: stationIcon }).addTo(map).bindPopup(popupHtml);
      marker.on('click', function() {
        try {
          window.parent.postMessage(JSON.stringify({ type: 'SELECT_PLACE', id: ps.id }), '*');
        } catch(e) {}
      });
    });

    // SOS Markers with Symbol + SOS Type Label
    var sosTypeMap = {
      PHYSICAL_SAFETY: 'Physical Threat',
      FIRE: 'Fire Outbreak',
      MEDICAL: 'Medical Emergency',
      ACCIDENT: 'Road Accident',
      HARASSMENT: 'Harassment',
      OTHER: 'Urgent Danger'
    };
    sosAlerts.forEach(function(sos) {
      if (sos.lat == null || sos.lon == null) return;
      bounds.push([sos.lat, sos.lon]);
      var sosLabel = sosTypeMap[sos.type] || sos.type || 'Emergency SOS';

      L.circle([sos.lat, sos.lon], {
        color: '#DC2626',
        fillColor: '#DC2626',
        fillOpacity: 0.16,
        weight: 2,
        radius: sos.isPrecise ? 120 : 400
      }).addTo(map);

      var sosIcon = L.divIcon({
        className: 'custom-icon',
        html: '<div style="display:flex;flex-direction:column;align-items:center;transform:translate(-50%,-50%);">' +
          '<div style="background:#DC2626;color:#fff;font-size:10px;font-weight:800;padding:2px 7px;border-radius:999px;border:1.5px solid #fff;white-space:nowrap;box-shadow:0 2px 6px rgba(0,0,0,0.45);margin-bottom:2px;">SOS • ' + sosLabel + '</div>' +
          '<div class="sos-marker" title="SOS Incident">🚨</div></div>',
        iconSize: [0, 0],
        iconAnchor: [0, 0]
      });
      var sosPopup = '<div class="popup-title" style="color:#DC2626">🚨 SOS • ' + sosLabel + ' (' + sos.status + ')</div>' +
        '<div class="popup-desc">' +
        (sos.senderName ? '<b>Citizen:</b> ' + sos.senderName + '<br>' : '') +
        (sos.address ? sos.address + '<br>' : '') +
        '<b>GPS:</b> ' + Number(sos.lat).toFixed(4) + ', ' + Number(sos.lon).toFixed(4) + (sos.isPrecise ? ' (Exact)' : ' (Approx)') + '<br>' +
        'Responders: ' + sos.responders + '</div>' +
        '<a class="popup-btn" style="background:#DC2626" target="_blank" href="' + sos.directionsUrl + '">🗺️ Navigate to SOS</a>';
      L.marker([sos.lat, sos.lon], { icon: sosIcon }).addTo(map).bindPopup(sosPopup);
    });

    // Nearby Community Helpers
    helpers.forEach(function(h) {
      if (!h.lat || !h.lon) return;
      var hIcon = L.divIcon({
        className: 'custom-icon',
        html: '<div class="helper-marker" title="Community Member">👥</div>',
        iconSize: [28, 28],
        iconAnchor: [14, 14]
      });
      L.marker([h.lat, h.lon], { icon: hIcon }).addTo(map)
        .bindPopup('<div class="popup-title">👥 ' + h.name + '</div><div class="popup-desc">~' + h.distance + 'm away • ' + (h.isVerified ? 'Verified Responder' : 'Community Member') + '</div>');
    });

    // Fit nearby bounds unless explicitly focused on a target SOS
    if (!hasCustomFocus && bounds.length > 1) {
      map.fitBounds(bounds, { padding: [36, 36], maxZoom: 15 });
    }

    // Notify parent when user pans map significantly
    map.on('dragend', function() {
      try {
        var c = map.getCenter();
        var b = map.getBounds();
        var latSpan = Math.abs(b.getNorth() - b.getSouth());
        var radiusKm = Math.min(Math.max(Math.round(latSpan * 55), 5), 40);
        window.parent.postMessage(JSON.stringify({ type: 'MAP_MOVED', lat: c.lat, lon: c.lng, radiusKm: radiusKm }), '*');
      } catch(e) {}
    });
  </script>
</body>
</html>`;
  };

  const openDirections = (place) => {
    const url =
      place?.directionsUrl ||
      `https://www.google.com/maps/dir/?api=1&destination=${place.latitude},${place.longitude}`;
    Linking.openURL(url).catch(() => {});
  };

  const dialPhone = (phone) => {
    Linking.openURL(`tel:${phone || '112'}`).catch(() => {});
  };

  return (
    <View style={styles.container}>
      {/* Location Sharing Consent Banner */}
      <View
        style={[
          styles.sharingBar,
          {
            backgroundColor: isSharingLocation ? '#ECFDF5' : colors.surface,
            borderColor: isSharingLocation ? '#10B981' : colors.border
          }
        ]}
      >
        <View style={{ flex: 1 }}>
          <View style={styles.sharingHeaderRow}>
            <Text style={{ fontSize: 16 }}>{isSharingLocation ? '🟢' : '🔒'}</Text>
            <Text
              style={[
                typography.subtitle,
                { color: isSharingLocation ? '#065F46' : colors.textPrimary, marginLeft: 6 }
              ]}
            >
              {isSharingLocation ? 'Nearby Location Sharing Active' : 'Location Private (Default)'}
            </Text>
          </View>
          <Text style={[typography.caption, { color: colors.textSecondary, marginTop: 2 }]}>
            {isSharingLocation
              ? 'Approximate location visible to verified community responders within 500m'
              : 'Opt-in to allow nearby community responders to see you on live map'}
          </Text>
        </View>

        <AppButton
          title={isSharingLocation ? 'Revoke' : 'Share (15m)'}
          variant={isSharingLocation ? 'danger' : 'primary'}
          size="sm"
          onPress={onToggleSharing}
          style={{ marginLeft: 8 }}
        />
      </View>

      {/* Map Mode Switcher (Map vs Radar) */}
      <View style={styles.modeSwitchRow}>
        <TouchableOpacity
          style={[
            styles.modeSwitchBtn,
            viewMode === 'MAP' && { backgroundColor: colors.primary }
          ]}
          onPress={() => setViewMode('MAP')}
        >
          <Text style={[styles.modeSwitchText, viewMode === 'MAP' && { color: '#FFFFFF' }]}>
            🗺️ Interactive Map
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[
            styles.modeSwitchBtn,
            viewMode === 'RADAR' && { backgroundColor: colors.primary }
          ]}
          onPress={() => setViewMode('RADAR')}
        >
          <Text style={[styles.modeSwitchText, viewMode === 'RADAR' && { color: '#FFFFFF' }]}>
            🛰️ List View ({allFacilities.length + nearbyUsers.length + activeSosMarkers.length})
          </Text>
        </TouchableOpacity>
      </View>

      {/* Map Category Filter Tabs */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.filterRow}
      >
        {[
          { key: 'ALL', label: `All (${allFacilities.length + nearbyUsers.length + activeSosMarkers.length})`, color: colors.primary },
          { key: 'POLICE', label: `👮 Police (${allFacilities.filter((p) => p.category === 'POLICE').length})`, color: '#1E40AF' },
          { key: 'HOSPITAL', label: `🏥 Hospitals (${allFacilities.filter((p) => p.category === 'HOSPITAL').length})`, color: '#059669' },
          { key: 'FIRE', label: `🚒 Fire (${allFacilities.filter((p) => p.category === 'FIRE').length})`, color: '#D97706' },
          { key: 'EMERGENCY', label: `🆘 Emergency (${allFacilities.filter((p) => p.category === 'EMERGENCY').length})`, color: '#E11D48' },
          { key: 'SOS', label: `🚨 SOS (${activeSosMarkers.length})`, color: colors.emergency },
          { key: 'USERS', label: `👥 Helpers (${nearbyUsers.length})`, color: '#047857' }
        ].map((f) => {
          const isSelected = activeFilter === f.key;
          return (
            <TouchableOpacity
              key={f.key}
              style={[
                styles.filterPill,
                {
                  backgroundColor: isSelected ? f.color : colors.surfaceSecondary,
                  borderColor: isSelected ? f.color : colors.border
                }
              ]}
              onPress={() => handleFilterSelect(f.key)}
            >
              <Text style={[styles.filterText, { color: isSelected ? '#FFFFFF' : colors.textSecondary }]}>
                {f.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      {/* Map Rendering Container */}
      <View style={[styles.mapContainer, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        {!hasCoords ? (
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 }}>
            <ActivityIndicator size="large" color={colors.primary} />
            <Text style={[typography.subtitle, { color: colors.textPrimary, marginTop: 12 }]}>
              Acquiring Live GPS Location...
            </Text>
            {onRecenterGps && (
              <AppButton
                title="Detect My GPS"
                size="sm"
                onPress={onRecenterGps}
                style={{ marginTop: 12 }}
              />
            )}
          </View>
        ) : viewMode === 'MAP' ? (
          <View style={styles.webVisualMapContainer}>
            <iframe
              title="SafeCircle Live Safety Map"
              srcDoc={generateLeafletHtml()}
              style={{
                width: '100%',
                height: '100%',
                border: 0,
                borderRadius: 12
              }}
            />

            {isLoadingPlaces && (
              <View style={styles.mapLoadingBadge}>
                <ActivityIndicator size="small" color="#FFFFFF" />
                <Text style={styles.mapLoadingText}>Loading emergency places...</Text>
              </View>
            )}

            {pannedCenter && onSearchArea && (
              <TouchableOpacity
                style={styles.searchAreaBtn}
                onPress={() => {
                  const target = pannedCenter;
                  setPannedCenter(null);
                  onSearchArea(target);
                }}
              >
                <Text style={styles.searchAreaText}>🔄 Search This Area</Text>
              </TouchableOpacity>
            )}

            {onRecenterGps && (
              <TouchableOpacity
                style={styles.recenterBtn}
                onPress={() => {
                  setPannedCenter(null);
                  onRecenterGps();
                }}
              >
                <Text style={{ fontSize: 18 }}>🎯</Text>
              </TouchableOpacity>
            )}

            <View style={styles.webMapOverlayBadge}>
              <Text style={styles.webMapOverlayText}>
                📍 ({centerLat.toFixed(4)}, {centerLon.toFixed(4)}) • {filterPlaces.length} Emergency Places Shown
              </Text>
            </View>
          </View>
        ) : (
          <View style={styles.webMapFallback}>
            <View style={styles.radarHeader}>
              <Text style={[typography.subtitle, { color: colors.textPrimary }]}>
                🛰️ Hyperlocal Emergency List
              </Text>
              <TouchableOpacity onPress={onRefresh}>
                <Text style={[typography.caption, { color: colors.primary, fontWeight: '700' }]}>
                  🔄 Refresh
                </Text>
              </TouchableOpacity>
            </View>

            <ScrollView style={{ flex: 1 }}>
              {showSos && activeSosMarkers.length > 0 && (
                <View style={{ marginBottom: 12 }}>
                  <Text style={[typography.caption, { color: colors.emergency, fontWeight: '800' }]}>
                    ACTIVE SOS INCIDENTS
                  </Text>
                  {activeSosMarkers.map((sos) => (
                    <TouchableOpacity
                      key={sos.id}
                      style={[styles.radarItem, { borderColor: colors.emergency, backgroundColor: colors.emergencyBg }]}
                      onPress={() => onSelectSos && onSelectSos(sos)}
                    >
                      <Text style={{ fontSize: 20 }}>🚨</Text>
                      <View style={{ flex: 1, marginLeft: 8 }}>
                        <Text style={[typography.subtitle, { color: colors.emergency }]}>
                          {sos.emergencyType} • {sos.status}
                        </Text>
                        <Text style={[typography.caption, { color: colors.textSecondary }]}>
                          Approx: {sos.address} • {sos.responderCount} responders
                        </Text>
                      </View>
                    </TouchableOpacity>
                  ))}
                </View>
              )}

              {filterPlaces.length > 0 && (
                <View style={{ marginBottom: 12 }}>
                  <Text style={[typography.caption, { color: '#1E40AF', fontWeight: '800', marginBottom: 4 }]}>
                    NEARBY EMERGENCY SERVICES
                  </Text>
                  {filterPlaces.map((ps) => {
                    const pin = getPinInfo(ps.category);
                    return (
                      <TouchableOpacity
                        key={ps.id || ps.stationId || ps._id}
                        style={[styles.radarItem, { borderColor: '#CBD5E1', backgroundColor: '#F8FAFC' }]}
                        onPress={() => setSelectedPlace(ps)}
                      >
                        <Text style={{ fontSize: 20 }}>{pin.emoji}</Text>
                        <View style={{ flex: 1, marginLeft: 8 }}>
                          <Text style={[typography.subtitle, { color: colors.textPrimary }]}>{ps.name}</Text>
                          <Text style={[typography.caption, { color: colors.textSecondary }]}>
                            {ps.distanceKm !== null && ps.distanceKm !== undefined ? `${ps.distanceKm} km away` : 'Nearby'} • {ps.address}
                          </Text>
                        </View>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              )}

              {showUsers && (
                <View>
                  <Text style={[typography.caption, { color: '#047857', fontWeight: '800' }]}>
                    OPTED-IN COMMUNITY USERS (500M)
                  </Text>
                  {nearbyUsers.length === 0 ? (
                    <Text style={[typography.caption, { color: colors.textMuted, marginVertical: 4 }]}>
                      No active users currently sharing live location in 500m.
                    </Text>
                  ) : (
                    nearbyUsers.map((u) => (
                      <View
                        key={u.id}
                        style={[styles.radarItem, { borderColor: '#A7F3D0', backgroundColor: '#ECFDF5' }]}
                      >
                        <Text style={{ fontSize: 18 }}>{u.isVerifiedResponder ? '🛡️' : '👤'}</Text>
                        <View style={{ flex: 1, marginLeft: 8 }}>
                          <Text style={[typography.subtitle, { color: '#065F46' }]}>
                            {u.displayName} {u.isVerifiedResponder && '• Verified Responder'}
                          </Text>
                          <Text style={[typography.caption, { color: colors.textSecondary }]}>
                            ~{u.distanceMeters}m away • Updated recently
                          </Text>
                        </View>
                      </View>
                    ))
                  )}
                </View>
              )}
            </ScrollView>
          </View>
        )}
      </View>

      {/* API Error or Empty Notice */}
      {placesError ? (
        <View style={[styles.statusNotice, { backgroundColor: '#FEF2F2', borderColor: '#FCA5A5' }]}>
          <Text style={{ color: '#991B1B', fontSize: 12, flex: 1 }}>⚠️ {placesError}</Text>
          {onRefresh && (
            <TouchableOpacity onPress={onRefresh}>
              <Text style={{ color: '#DC2626', fontWeight: '700', fontSize: 12 }}>Retry</Text>
            </TouchableOpacity>
          )}
        </View>
      ) : !isLoadingPlaces && filterPlaces.length === 0 && activeFilter !== 'SOS' && activeFilter !== 'USERS' ? (
        <View style={[styles.statusNotice, { backgroundColor: '#F8FAFC', borderColor: '#CBD5E1' }]}>
          <Text style={{ color: '#475569', fontSize: 12, flex: 1 }}>
            No {activeFilter === 'ALL' ? 'emergency places' : activeFilter.toLowerCase()} found nearby. Tap Refresh to reload.
          </Text>
        </View>
      ) : null}

      {/* Selected Place Detail Card */}
      {selectedPlace && (
        <AppCard style={[styles.detailCard, { backgroundColor: colors.surface, borderColor: getPinInfo(selectedPlace.category).bg }]}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <View style={{ flex: 1 }}>
              <Text style={[typography.caption, { color: getPinInfo(selectedPlace.category).bg, fontWeight: '800' }]}>
                {getPinInfo(selectedPlace.category).emoji} {getPinInfo(selectedPlace.category).label.toUpperCase()}
                {selectedPlace.distanceKm !== null && selectedPlace.distanceKm !== undefined
                  ? ` • ${selectedPlace.distanceKm} km away`
                  : ''}
              </Text>
              <Text style={[typography.h3, { color: colors.textPrimary, marginTop: 2 }]}>{selectedPlace.name}</Text>
              <Text style={[typography.caption, { color: colors.textSecondary, marginTop: 2 }]}>
                {selectedPlace.address}
              </Text>
              <Text style={[typography.caption, { color: colors.primary, fontWeight: '700', marginTop: 4 }]}>
                Source: {selectedPlace.dataSource}
              </Text>
            </View>
            <TouchableOpacity onPress={() => setSelectedPlace(null)} style={{ padding: 4 }}>
              <Text style={{ fontSize: 18, color: colors.textMuted }}>✕</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.detailBtnRow}>
            <AppButton
              title={`📞 Call ${selectedPlace.phone || '112'}`}
              variant="outline"
              size="sm"
              onPress={() => dialPhone(selectedPlace.phone)}
              style={{ flex: 1, marginRight: 8 }}
            />
            <AppButton
              title="🗺️ Directions"
              variant="primary"
              size="sm"
              onPress={() => openDirections(selectedPlace)}
              style={{ flex: 1 }}
            />
          </View>
        </AppCard>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    marginVertical: 8
  },
  sharingBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 12,
    borderRadius: 8,
    borderWidth: 1,
    marginBottom: 8
  },
  sharingHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center'
  },
  filterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingBottom: 10
  },
  filterPill: {
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1
  },
  filterText: {
    fontSize: 12.5,
    fontWeight: '700'
  },
  mapContainer: {
    height: 360,
    borderRadius: 12,
    borderWidth: 1,
    overflow: 'hidden'
  },
  modeSwitchRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 8
  },
  modeSwitchBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#CBD5E1'
  },
  modeSwitchText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#475569'
  },
  webVisualMapContainer: {
    flex: 1,
    width: '100%',
    height: '100%',
    position: 'relative'
  },
  mapLoadingBadge: {
    position: 'absolute',
    top: 10,
    left: 50,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(15, 23, 42, 0.85)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 20
  },
  mapLoadingText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '600',
    marginLeft: 6
  },
  searchAreaBtn: {
    position: 'absolute',
    top: 10,
    alignSelf: 'center',
    backgroundColor: '#0F172A',
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 20
  },
  searchAreaText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700'
  },
  recenterBtn: {
    position: 'absolute',
    bottom: 42,
    right: 12,
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 4,
    elevation: 4
  },
  webMapOverlayBadge: {
    position: 'absolute',
    bottom: 8,
    left: 8,
    right: 8,
    backgroundColor: 'rgba(15, 23, 42, 0.82)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 6
  },
  webMapOverlayText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '600',
    textAlign: 'center'
  },
  webMapFallback: {
    flex: 1,
    padding: 12
  },
  radarHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8
  },
  radarItem: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 10,
    borderRadius: 8,
    borderWidth: 1,
    marginBottom: 6
  },
  statusNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 10,
    borderRadius: 8,
    borderWidth: 1,
    marginTop: 8
  },
  detailCard: {
    marginTop: 8,
    padding: 12,
    borderWidth: 1.5
  },
  detailBtnRow: {
    flexDirection: 'row',
    marginTop: 10
  }
});

export default LiveMapView;
