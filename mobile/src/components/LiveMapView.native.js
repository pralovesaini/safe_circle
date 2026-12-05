import React, { useState, useRef, useEffect, useMemo } from 'react';
import {
  StyleSheet,
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  Linking,
  Platform,
  ActivityIndicator,
  Alert
} from 'react-native';
import MapView, { Marker, Circle, UrlTile } from 'react-native-maps';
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
  const mapRef = useRef(null);

  const [internalFilter, setInternalFilter] = useState('ALL');
  const activeFilter = controlledFilter !== undefined ? controlledFilter : internalFilter;
  const handleFilterSelect = (key) => {
    setInternalFilter(key);
    if (onFilterChange) onFilterChange(key);
  };
  const [selectedPlace, setSelectedPlace] = useState(null);
  const [hasPanned, setHasPanned] = useState(false);
  const [visibleRegion, setVisibleRegion] = useState(null);

  const hasCoords = userLocation?.latitude != null && userLocation?.longitude != null;
  const centerLat = hasCoords ? Number(userLocation.latitude) : null;
  const centerLon = hasCoords ? Number(userLocation.longitude) : null;
  const targetLat = focusLocation?.latitude ?? centerLat;
  const targetLon = focusLocation?.longitude ?? centerLon;

  // Merge and deduplicate facilities by id and rounded coordinates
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

  // Smoothly animate camera when userLocation or focusLocation changes meaningfully
  const prevCenterRef = useRef({ lat: targetLat, lon: targetLon });
  useEffect(() => {
    if (targetLat == null || targetLon == null) return;
    const prevLat = prevCenterRef.current.lat ?? targetLat;
    const prevLon = prevCenterRef.current.lon ?? targetLon;
    const dLat = Math.abs(prevLat - targetLat);
    const dLon = Math.abs(prevLon - targetLon);
    if ((dLat > 0.001 || dLon > 0.001 || prevCenterRef.current.lat == null) && mapRef.current) {
      prevCenterRef.current = { lat: targetLat, lon: targetLon };
      mapRef.current.animateToRegion(
        {
          latitude: targetLat,
          longitude: targetLon,
          latitudeDelta: focusLocation ? 0.015 : 0.035,
          longitudeDelta: focusLocation ? 0.015 : 0.035
        },
        600
      );
      setHasPanned(false);
    }
  }, [targetLat, targetLon, focusLocation]);

  const handleRecenterPress = () => {
    setHasPanned(false);
    if (onRecenterGps) {
      onRecenterGps();
    }
    if (mapRef.current && centerLat != null && centerLon != null) {
      mapRef.current.animateToRegion(
        {
          latitude: centerLat,
          longitude: centerLon,
          latitudeDelta: 0.03,
          longitudeDelta: 0.03
        },
        500
      );
    }
  };

  const handleSearchVisibleArea = () => {
    if (!visibleRegion || !onSearchArea) return;
    setHasPanned(false);
    const radiusKm = Math.min(Math.max(Math.round(visibleRegion.latitudeDelta * 55), 5), 40);
    onSearchArea({
      latitude: visibleRegion.latitude,
      longitude: visibleRegion.longitude,
      radiusKm
    });
  };

  const openDirections = (place) => {
    const lat = place.latitude;
    const lon = place.longitude;
    const label = encodeURIComponent(place.name || 'Emergency Facility');
    const url =
      Platform.OS === 'ios'
        ? `http://maps.apple.com/?daddr=${lat},${lon}&q=${label}`
        : place.directionsUrl || `https://www.google.com/maps/dir/?api=1&destination=${lat},${lon}`;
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
              <Text
                style={[
                  styles.filterText,
                  { color: isSelected ? '#FFFFFF' : colors.textSecondary }
                ]}
              >
                {f.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      {/* Native MapView Rendering Container */}
      <View style={[styles.mapContainer, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        {hasCoords ? (
          <MapView
            ref={mapRef}
            style={styles.nativeMap}
            mapType={Platform.OS === 'android' ? 'none' : 'standard'}
            loadingEnabled
            initialRegion={{
              latitude: centerLat,
              longitude: centerLon,
              latitudeDelta: 0.04,
              longitudeDelta: 0.04
            }}
            onMapReady={() => console.log('[LiveMapView.native] Map ready at', centerLat, centerLon)}
            rotateEnabled
            zoomEnabled
            scrollEnabled
            pitchEnabled
            showsCompass
            showsScale
            onRegionChangeComplete={(reg) => {
              setVisibleRegion(reg);
              if (
                Math.abs(reg.latitude - centerLat) > 0.015 ||
                Math.abs(reg.longitude - centerLon) > 0.015
              ) {
                setHasPanned(true);
              }
            }}
          >
            {/* OpenStreetMap tile layer ensures crisp map tiles even if Apple MapKit tiles are offline/blocked in Simulator */}
            <UrlTile
              urlTemplate="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
              maximumZ={19}
              flipY={false}
            />
            {/* 500m Safety Perimeter */}
            <Circle
              center={{ latitude: centerLat, longitude: centerLon }}
              radius={500}
              fillColor="rgba(37, 99, 235, 0.12)"
              strokeColor="rgba(37, 99, 235, 0.55)"
              strokeWidth={2}
            />

            {/* Custom User GPS Location Indicator */}
            <Marker
              coordinate={{ latitude: centerLat, longitude: centerLon }}
              title="📍 Your Live Location"
              description="500m Safety Perimeter Center"
              anchor={{ x: 0.5, y: 0.5 }}
            >
              <View style={styles.userLocationOuter}>
                <View style={styles.userLocationInner} />
              </View>
            </Marker>

          {/* Emergency Facilities Markers (Police, Hospitals, Fire, Emergency) */}
          {filterPlaces.map((facility) => {
            const pin = getPinInfo(facility.category);
            return (
              <Marker
                key={facility.id || facility.stationId || facility._id}
                coordinate={{ latitude: facility.latitude, longitude: facility.longitude }}
                title={`${pin.emoji} ${facility.name}`}
                description={`${facility.distanceKm !== null ? `${facility.distanceKm} km away • ` : ''}Helpline: ${facility.phone || '112'}`}
                onPress={() => setSelectedPlace(facility)}
              >
                <View style={[styles.policePin, { backgroundColor: pin.bg }]}>
                  <Text style={{ fontSize: 16 }}>{pin.emoji}</Text>
                </View>
              </Marker>
            );
          })}

          {/* Active SOS Markers */}
          {showSos &&
            activeSosMarkers.map((sos) => {
              const sosLat = sos.latitude ?? sos.approximateLatitude;
              const sosLon = sos.longitude ?? sos.approximateLongitude;
              if (sosLat == null || sosLon == null) return null;
              const sosLabel = getSosTypeLabel(sos.emergencyType);
              return (
                <Marker
                  key={sos.id || sos._id}
                  coordinate={{
                    latitude: sosLat,
                    longitude: sosLon
                  }}
                  title={`🚨 SOS • ${sosLabel}${sos.senderName ? ` (${sos.senderName})` : ''}`}
                  description={`${sos.isPreciseLocation ? 'Exact GPS' : 'Approx'}: ${sosLat.toFixed(4)}, ${sosLon.toFixed(4)} • Responders: ${sos.responderCount || 0}`}
                  onPress={() => onSelectSos && onSelectSos(sos)}
                >
                  <View style={{ alignItems: 'center' }}>
                    <View style={styles.sosLabelBadge}>
                      <Text style={styles.sosLabelText}>SOS • {sosLabel}</Text>
                    </View>
                    <View style={[styles.policePin, { backgroundColor: '#DC2626' }]}>
                      <Text style={{ fontSize: 16 }}>🚨</Text>
                    </View>
                  </View>
                </Marker>
              );
            })}

          {/* Opted-in Community Users (within 500m) */}
          {showUsers &&
            nearbyUsers.map((u) => (
              <Marker
                key={u.id}
                coordinate={{
                  latitude: u.approximateLatitude,
                  longitude: u.approximateLongitude
                }}
                title={u.displayName}
                description={`${u.distanceMeters}m away • ${u.isVerifiedResponder ? 'Verified Responder' : 'Community Member'}`}
              >
                <View style={[styles.policePin, { backgroundColor: '#10B981', width: 28, height: 28, borderRadius: 14 }]}>
                  <Text style={{ fontSize: 13 }}>👥</Text>
                </View>
              </Marker>
            ))}
          </MapView>
        ) : (
          <View style={styles.gpsWaitingBox}>
            <ActivityIndicator size="large" color={colors.primary} />
            <Text style={[typography.subtitle, { color: colors.textPrimary, marginTop: 12 }]}>
              Acquiring Live GPS Location...
            </Text>
            <Text style={[typography.caption, { color: colors.textSecondary, marginTop: 4, textAlign: 'center', paddingHorizontal: 24 }]}>
              Allow location permission or tap below to center map on your live position.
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
        )}

        {/* Loading Overlay Badge */}
        {isLoadingPlaces && (
          <View style={styles.mapLoadingBadge}>
            <ActivityIndicator size="small" color="#FFFFFF" />
            <Text style={styles.mapLoadingText}>Fetching live emergency places...</Text>
          </View>
        )}

        {/* Search Visible Map Area Button (Appears on Pan when not already fetching) */}
        {hasPanned && !isLoadingPlaces && onSearchArea && (
          <TouchableOpacity style={styles.searchAreaBtn} onPress={handleSearchVisibleArea}>
            <Text style={styles.searchAreaText}>🔄 Search This Area</Text>
          </TouchableOpacity>
        )}

        {/* Floating Recenter on GPS Location Button */}
        <TouchableOpacity
          style={styles.recenterBtn}
          onPress={handleRecenterPress}
          accessibilityLabel="Return to current GPS location"
        >
          <Text style={{ fontSize: 18 }}>🎯</Text>
        </TouchableOpacity>
      </View>

      {/* API Error or Empty State Feedback */}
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
            No {activeFilter === 'ALL' ? 'emergency places' : activeFilter.toLowerCase()} found in this view. Try panning out or tapping Refresh.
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
    width: '100%',
    borderRadius: 12,
    borderWidth: 1,
    overflow: 'hidden',
    position: 'relative'
  },
  nativeMap: {
    flex: 1,
    width: '100%',
    height: 360
  },
  gpsWaitingBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20
  },
  userLocationOuter: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: 'rgba(37, 99, 235, 0.28)',
    alignItems: 'center',
    justifyContent: 'center'
  },
  userLocationInner: {
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: '#2563EB',
    borderWidth: 2,
    borderColor: '#FFFFFF'
  },
  policePin: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#1E40AF',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#FFFFFF',
    shadowColor: '#000',
    shadowOpacity: 0.3,
    shadowRadius: 4,
    elevation: 4
  },
  sosLabelBadge: {
    backgroundColor: '#DC2626',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
    marginBottom: 2
  },
  sosLabelText: {
    color: '#FFFFFF',
    fontSize: 9,
    fontWeight: '800'
  },
  mapLoadingBadge: {
    position: 'absolute',
    top: 10,
    left: 10,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(15, 23, 42, 0.85)',
    paddingHorizontal: 10,
    paddingVertical: 6,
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
    paddingVertical: 7,
    borderRadius: 20,
    elevation: 4
  },
  searchAreaText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700'
  },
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
    borderColor: '#CBD5E1',
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 4,
    elevation: 5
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
