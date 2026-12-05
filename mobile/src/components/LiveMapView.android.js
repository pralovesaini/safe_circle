import React, { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import {
  StyleSheet,
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  Linking,
  ActivityIndicator,
  Alert
} from 'react-native';
import { WebView } from 'react-native-webview';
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
  const webViewRef = useRef(null);

  const [internalFilter, setInternalFilter] = useState('ALL');
  const activeFilter = controlledFilter !== undefined ? controlledFilter : internalFilter;
  const handleFilterSelect = (key) => {
    setInternalFilter(key);
    if (onFilterChange) onFilterChange(key);
  };

  const [selectedPlace, setSelectedPlace] = useState(null);
  const [pannedCenter, setPannedCenter] = useState(null);
  const webViewReadyRef = useRef(false);
  const lastFittedCenterRef = useRef(null);

  const hasCoords = userLocation?.latitude != null && userLocation?.longitude != null;
  const centerLat = hasCoords ? Number(userLocation.latitude) : null;
  const centerLon = hasCoords ? Number(userLocation.longitude) : null;
  const focusLat = focusLocation?.latitude ?? centerLat;
  const focusLon = focusLocation?.longitude ?? centerLon;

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

  const showSos = activeFilter === 'ALL' || activeFilter === 'SOS';
  const showUsers = activeFilter === 'ALL' || activeFilter === 'USERS';

  const filterPlaces = useMemo(() => {
    return allFacilities.filter((p) => {
      if (activeFilter === 'ALL') return true;
      if (activeFilter === 'SOS' || activeFilter === 'USERS') return false;
      return p.category === activeFilter;
    });
  }, [allFacilities, activeFilter]);

  const getPinInfo = (category) => {
    switch (category) {
      case 'HOSPITAL':
        return { emoji: '🏥', bg: '#059669', color: '#059669', label: 'Hospital / Medical' };
      case 'FIRE':
        return { emoji: '🚒', bg: '#D97706', color: '#D97706', label: 'Fire Station' };
      case 'EMERGENCY':
        return { emoji: '🆘', bg: '#E11D48', color: '#E11D48', label: 'Emergency Care' };
      default:
        return { emoji: '👮', bg: '#1E40AF', color: '#1E40AF', label: 'Police Station' };
    }
  };

  const getSosTypeLabel = (type) => {
    const map = {
      PHYSICAL_SAFETY: 'Physical Threat',
      FIRE: 'Fire Outbreak',
      MEDICAL: 'Medical Emergency',
      ACCIDENT: 'Road Accident',
      HARASSMENT: 'Harassment',
      OTHER: 'Urgent Danger'
    };
    return map[type] || type || 'Emergency SOS';
  };

  const mapPayload = useMemo(() => {
    if (!hasCoords) return null;

    const activeSos = showSos ? activeSosMarkers : [];
    const activeUsers = showUsers ? nearbyUsers : [];

    return {
      centerLat,
      centerLon,
      focusLat,
      focusLon,
      hasCustomFocus: Boolean(focusLocation),
      places: filterPlaces.map((p) => {
        const pin = getPinInfo(p.category);
        return {
          id: p.id || p.stationId || p._id,
          name: p.name,
          category: p.category || 'POLICE',
          emoji: pin.emoji,
          bg: pin.bg,
          label: pin.label,
          lat: p.latitude,
          lon: p.longitude,
          address: p.address || '',
          phone: p.phone || '112',
          distanceKm: p.distanceKm,
          directionsUrl:
            p.directionsUrl ||
            `https://www.google.com/maps/dir/?api=1&destination=${p.latitude},${p.longitude}`
        };
      }),
      sosAlerts: activeSos.map((sos) => ({
        id: sos.id || sos._id,
        type: sos.emergencyType,
        typeLabel: getSosTypeLabel(sos.emergencyType),
        lat: sos.latitude ?? sos.approximateLatitude,
        lon: sos.longitude ?? sos.approximateLongitude,
        status: sos.status,
        responders: sos.responderCount ?? sos.responders?.length ?? 0,
        senderName: sos.senderName || sos.sender?.fullName || '',
        isPrecise: !!sos.isPreciseLocation,
        address: sos.address || sos.localityName || ''
      })),
      helpers: activeUsers.map((u) => ({
        name: u.displayName,
        lat: u.approximateLatitude,
        lon: u.approximateLongitude,
        distance: u.distanceMeters,
        isVerified: u.isVerifiedResponder
      }))
    };
  }, [hasCoords, centerLat, centerLon, focusLat, focusLon, focusLocation, filterPlaces, showSos, activeSosMarkers, showUsers, nearbyUsers]);

  const pushMapDataToWebView = useCallback((payload) => {
    if (!payload || !webViewReadyRef.current || !webViewRef.current) return;
    const prev = lastFittedCenterRef.current;
    const shouldFit =
      !prev ||
      Math.abs(prev.lat - payload.centerLat) > 0.004 ||
      Math.abs(prev.lon - payload.centerLon) > 0.004 ||
      prev.hadCustomFocus !== payload.hasCustomFocus ||
      (payload.places.length > 0 && prev.placeCount === 0);

    if (shouldFit) {
      lastFittedCenterRef.current = {
        lat: payload.centerLat,
        lon: payload.centerLon,
        hadCustomFocus: payload.hasCustomFocus,
        placeCount: payload.places.length
      };
    }

    const serialized = JSON.stringify(payload)
      .replace(/</g, '\\u003c')
      .replace(/\u2028/g, '\\u2028')
      .replace(/\u2029/g, '\\u2029');
    webViewRef.current.injectJavaScript(
      `window.updateMapData && window.updateMapData(${serialized}, ${shouldFit ? 'true' : 'false'}); true;`
    );
  }, []);

  useEffect(() => {
    pushMapDataToWebView(mapPayload);
  }, [mapPayload, pushMapDataToWebView]);

  // Keep WebView HTML static once coordinates exist so filters/updates never reload OSM tiles!
  const leafletHtml = useMemo(() => {
    if (!hasCoords) return '';

    return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
  <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
  <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
  <style>
    body, html, #map { margin: 0; padding: 0; width: 100%; height: 100%; font-family: sans-serif; background: #130B0E; }
    .user-marker { background: rgba(244, 100, 132, 0.25); border-radius: 50%; width: 28px; height: 28px; display: flex; align-items: center; justify-content: center; }
    .user-dot { width: 14px; height: 14px; background: #F46484; border-radius: 50%; border: 2.5px solid white; box-shadow: 0 0 10px #F46484; }
    .place-pin { color: white; border-radius: 50%; width: 32px; height: 32px; display: flex; align-items: center; justify-content: center; font-size: 16px; border: 2px solid white; box-shadow: 0 2px 6px rgba(0,0,0,0.35); }
    .sos-wrap { display: flex; flex-direction: column; align-items: center; }
    .sos-tag { background: #C81938; color: white; font-size: 10px; font-weight: 800; padding: 2px 6px; border-radius: 8px; border: 1.5px solid white; white-space: nowrap; margin-bottom: 2px; box-shadow: 0 2px 4px rgba(0,0,0,0.3); }
    .sos-marker { background: #C81938; color: white; border-radius: 50%; width: 34px; height: 34px; display: flex; align-items: center; justify-content: center; font-size: 17px; border: 2.5px solid white; box-shadow: 0 0 12px rgba(200,25,56,0.8); }
    .helper-marker { background: #10B981; color: white; border-radius: 50%; width: 28px; height: 28px; display: flex; align-items: center; justify-content: center; font-size: 14px; border: 2px solid white; }
    .popup-title { font-weight: 700; color: #1E1216; font-size: 13px; margin-bottom: 4px; }
    .popup-desc { font-size: 11px; color: #5D444C; margin-bottom: 6px; line-height: 1.35; }
  </style>
</head>
<body>
  <div id="map"></div>
  <script>
    var map = L.map('map', { zoomControl: true }).setView([${focusLat}, ${focusLon}], ${focusLocation ? 15 : 14});
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '© OpenStreetMap'
    }).addTo(map);

    var userLayer = L.layerGroup().addTo(map);
    var markersLayer = L.layerGroup().addTo(map);

    window.updateMapData = function(data, shouldFit) {
      if (!data) return;
      userLayer.clearLayers();
      markersLayer.clearLayers();

      L.circle([data.centerLat, data.centerLon], {
        color: 'rgba(244, 100, 132, 0.7)',
        fillColor: 'rgba(244, 100, 132, 0.16)',
        fillOpacity: 0.45,
        weight: 2,
        radius: 500
      }).addTo(userLayer);

      var userIcon = L.divIcon({
        className: 'custom-icon',
        html: '<div class="user-marker"><div class="user-dot"></div></div>',
        iconSize: [28, 28],
        iconAnchor: [14, 14]
      });
      L.marker([data.centerLat, data.centerLon], { icon: userIcon }).addTo(userLayer)
        .bindPopup('<div class="popup-title">📍 Your Live Location</div><div class="popup-desc">500m Safety Perimeter Center</div>');

      var bounds = [[data.centerLat, data.centerLon]];

      (data.places || []).forEach(function(p) {
        if (p.lat == null || p.lon == null) return;
        bounds.push([p.lat, p.lon]);
        var pIcon = L.divIcon({
          className: 'custom-icon',
          html: '<div class="place-pin" style="background:' + p.bg + ';">' + p.emoji + '</div>',
          iconSize: [32, 32],
          iconAnchor: [16, 16]
        });
        var m = L.marker([p.lat, p.lon], { icon: pIcon }).addTo(markersLayer);
        m.bindPopup('<div class="popup-title">' + p.emoji + ' ' + p.name + '</div><div class="popup-desc">' + (p.distanceKm != null ? p.distanceKm + ' km away • ' : '') + 'Helpline: ' + p.phone + '</div>');
        m.on('click', function() {
          try { window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'SELECT_PLACE', id: p.id })); } catch(e) {}
        });
      });

      (data.sosAlerts || []).forEach(function(s) {
        if (s.lat == null || s.lon == null) return;
        bounds.push([s.lat, s.lon]);
        var sIcon = L.divIcon({
          className: 'custom-icon',
          html: '<div class="sos-wrap"><div class="sos-tag">SOS • ' + s.typeLabel + '</div><div class="sos-marker">🚨</div></div>',
          iconSize: [130, 56],
          iconAnchor: [65, 38]
        });
        var m = L.marker([s.lat, s.lon], { icon: sIcon }).addTo(markersLayer);
        m.bindPopup('<div class="popup-title" style="color:#C81938;">🚨 SOS • ' + s.typeLabel + '</div><div class="popup-desc">Status: ' + s.status + (s.senderName ? '<br/>Citizen: ' + s.senderName : '') + '</div>');
        m.on('click', function() {
          try { window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'SELECT_SOS', id: s.id })); } catch(e) {}
        });
      });

      (data.helpers || []).forEach(function(h) {
        if (h.lat == null || h.lon == null) return;
        var hIcon = L.divIcon({
          className: 'custom-icon',
          html: '<div class="helper-marker">👥</div>',
          iconSize: [28, 28],
          iconAnchor: [14, 14]
        });
        L.marker([h.lat, h.lon], { icon: hIcon }).addTo(markersLayer)
          .bindPopup('<div class="popup-title">👥 ' + h.name + '</div><div class="popup-desc">~' + h.distance + 'm away</div>');
      });

      if (shouldFit) {
        if (data.hasCustomFocus) {
          map.setView([data.focusLat, data.focusLon], 15);
        } else if (bounds.length > 1) {
          map.fitBounds(bounds, { padding: [36, 36], maxZoom: 15 });
        } else {
          map.setView([data.centerLat, data.centerLon], 14);
        }
      }
    };

    map.on('dragend', function() {
      try {
        var c = map.getCenter();
        var b = map.getBounds();
        var latSpan = Math.abs(b.getNorth() - b.getSouth());
        var radiusKm = Math.min(Math.max(Math.round(latSpan * 55), 5), 40);
        window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'MAP_MOVED', lat: c.lat, lon: c.lng, radiusKm: radiusKm }));
      } catch(e) {}
    });
  </script>
</body>
</html>`;
  }, [hasCoords]);

  const handleWebViewMessage = (event) => {
    try {
      const msg = JSON.parse(event.nativeEvent.data);
      if (msg.type === 'SELECT_PLACE' && msg.id) {
        const found = allFacilities.find((p) => (p.id || p.stationId || p._id) === msg.id);
        if (found) setSelectedPlace(found);
      } else if (msg.type === 'SELECT_SOS' && msg.id && onSelectSos) {
        const foundSos = activeSosMarkers.find((s) => (s.id || s._id) === msg.id);
        if (foundSos) onSelectSos(foundSos);
      } else if (msg.type === 'MAP_MOVED' && msg.lat && msg.lon) {
        setPannedCenter({ latitude: msg.lat, longitude: msg.lon, radiusKm: msg.radiusKm || 20 });
      }
    } catch (e) {}
  };

  const openDirections = (place) => {
    const url =
      place?.directionsUrl ||
      `https://www.google.com/maps/dir/?api=1&destination=${place.latitude},${place.longitude}`;
    Linking.openURL(url).catch(() =>
      Alert.alert('Maps Unavailable', 'Could not open Maps application on this device.')
    );
  };

  const dialPhone = (phone) => {
    const num = phone || '112';
    Linking.openURL(`tel:${num}`).catch(() =>
      Alert.alert('Dialer Unavailable', `Please dial ${num} directly from your phone.`)
    );
  };

  return (
    <View style={styles.container}>
      {/* Location Sharing Consent Banner */}
      <View
        style={[
          styles.sharingBar,
          {
            backgroundColor: isSharingLocation ? colors.successBg : colors.surface,
            borderColor: isSharingLocation ? colors.success + '55' : colors.border
          }
        ]}
      >
        <View style={{ flex: 1 }}>
          <View style={styles.sharingHeaderRow}>
            <Text style={{ fontSize: 16 }}>{isSharingLocation ? '🟢' : '🔒'}</Text>
            <Text
              style={[
                typography.subtitle,
                { color: isSharingLocation ? colors.success : colors.textPrimary, marginLeft: 6 }
              ]}
            >
              {isSharingLocation ? 'Location Sharing Active' : 'Location Private'}
            </Text>
          </View>
          <Text style={[typography.caption, { color: colors.textSecondary, marginTop: 2 }]}>
            {isSharingLocation
              ? 'Visible to verified responders within 500m'
              : 'Tap Share to let nearby responders see you'}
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

      {/* Single-Row Scrollable Category Filter Tabs */}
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

      {/* Android Interactive OpenStreetMap Container */}
      <View style={[styles.mapContainer, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        {!hasCoords ? (
          <View style={styles.gpsWaitingBox}>
            <ActivityIndicator size="large" color={colors.primary} />
            <Text style={[typography.subtitle, { color: colors.textPrimary, marginTop: 12 }]}>
              Acquiring Live GPS Location...
            </Text>
            {onRecenterGps && (
              <AppButton title="Detect My GPS" size="sm" onPress={onRecenterGps} style={{ marginTop: 12 }} />
            )}
          </View>
        ) : (
          <View style={{ flex: 1 }}>
            <WebView
              ref={webViewRef}
              source={{ html: leafletHtml }}
              style={{ flex: 1, backgroundColor: 'transparent' }}
              originWhitelist={['*']}
              javaScriptEnabled
              domStorageEnabled
              mixedContentMode="always"
              nestedScrollEnabled
              onLoadEnd={() => {
                webViewReadyRef.current = true;
                pushMapDataToWebView(mapPayload);
              }}
              onMessage={handleWebViewMessage}
            />

            {isLoadingPlaces && (
              <View style={styles.mapLoadingBadge}>
                <ActivityIndicator size="small" color="#FFFFFF" />
                <Text style={styles.mapLoadingText}>Fetching live emergency places...</Text>
              </View>
            )}

            {pannedCenter && !isLoadingPlaces && onSearchArea && (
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
          </View>
        )}
      </View>

      {/* API Error or Empty State */}
      {placesError ? (
        <View style={[styles.statusNotice, { backgroundColor: colors.emergencyBg, borderColor: colors.emergency + '55' }]}>
          <Text style={{ color: colors.emergency, fontSize: 12, flex: 1 }}>⚠️ {placesError}</Text>
          {onRefresh && (
            <TouchableOpacity onPress={onRefresh}>
              <Text style={{ color: colors.emergency, fontWeight: '700', fontSize: 12 }}>Retry</Text>
            </TouchableOpacity>
          )}
        </View>
      ) : null}

      {/* Selected Place Bottom Detail Card */}
      {selectedPlace && (
        <AppCard style={[styles.detailCard, { backgroundColor: colors.surface, borderColor: getPinInfo(selectedPlace.category).bg }]}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <View style={{ flex: 1 }}>
              <Text style={[typography.caption, { color: getPinInfo(selectedPlace.category).bg, fontWeight: '800' }]}>
                {getPinInfo(selectedPlace.category).emoji} {getPinInfo(selectedPlace.category).label.toUpperCase()}
                {selectedPlace.distanceKm != null ? ` • ${selectedPlace.distanceKm} km away` : ''}
              </Text>
              <Text style={[typography.h3, { color: colors.textPrimary, marginTop: 2 }]}>{selectedPlace.name}</Text>
              <Text style={[typography.caption, { color: colors.textSecondary, marginTop: 2 }]}>{selectedPlace.address}</Text>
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
  container: { marginVertical: 8 },
  sharingBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 10
  },
  sharingHeaderRow: { flexDirection: 'row', alignItems: 'center' },
  filterRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingBottom: 10 },
  filterPill: { paddingHorizontal: 13, paddingVertical: 8, borderRadius: 20, borderWidth: 1 },
  filterText: { fontSize: 12.5, fontWeight: '700' },
  mapContainer: { height: 370, width: '100%', borderRadius: 14, borderWidth: 1, overflow: 'hidden' },
  gpsWaitingBox: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 20 },
  mapLoadingBadge: {
    position: 'absolute',
    top: 10,
    left: 10,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(30, 18, 22, 0.86)',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 20
  },
  mapLoadingText: { color: '#FFFFFF', fontSize: 11, fontWeight: '600', marginLeft: 6 },
  searchAreaBtn: {
    position: 'absolute',
    top: 10,
    alignSelf: 'center',
    backgroundColor: '#A41D3D',
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 20,
    elevation: 4
  },
  searchAreaText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  recenterBtn: {
    position: 'absolute',
    bottom: 14,
    right: 14,
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    elevation: 5
  },
  statusNotice: { flexDirection: 'row', alignItems: 'center', padding: 10, borderRadius: 10, borderWidth: 1, marginTop: 8 },
  detailCard: { marginTop: 10, padding: 14, borderWidth: 1.5 },
  detailBtnRow: { flexDirection: 'row', marginTop: 10 }
});

export default LiveMapView;
