import React, { useState, useEffect, useCallback, useRef } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  StyleSheet,
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
  Linking,
  Alert,
  Platform
} from 'react-native';
import { useSelector, useDispatch } from 'react-redux';
import { useIsFocused } from '@react-navigation/native';
import { useTheme } from '../../theme/ThemeContext.js';
import { AppBackground } from '../../components/AppBackground.js';
import { Emergency112Bar } from '../../components/Emergency112Bar.js';
import { AppCard } from '../../components/AppCard.js';
import { AppButton } from '../../components/AppButton.js';
// NOTE: Omit .js extension so Metro picks LiveMapView.native.js on iOS/Android and LiveMapView.js on Web
import { LiveMapView } from '../../components/LiveMapView';
import { mapApi } from '../../services/mapApi.js';
import chatSocket from '../../services/chatSocket.js';
import { locationService, LOCATION_STATUS } from '../../services/locationService.js';
import {
  setPoliceStations,
  setNearbyUsers,
  setLocationSharing
} from '../../redux/slices/sosSlice.js';
import { setLiveGpsLocation } from '../../redux/slices/localitySlice.js';

export const MapScreen = ({ navigation }) => {
  const { colors, typography, spacing } = useTheme();
  const isFocused = useIsFocused();
  const dispatch = useDispatch();

  const user = useSelector((state) => state.auth.user);
  const selectedLocality =
    useSelector((state) => state.locality.selectedLocality) ||
    useSelector((state) => state.locality.currentLocality) ||
    user?.locality;
  const reduxGps = useSelector((state) => state.locality.liveGpsLocation);

  const policeStations = useSelector((state) => state.sos.policeStations) || [];
  const nearbyUsers = useSelector((state) => state.sos.nearbyUsers) || [];
  const isSharingLocation = useSelector((state) => state.sos.isSharingLocation) || false;

  const [activeSosList, setActiveSosList] = useState([]);
  const [emergencyPlaces, setEmergencyPlaces] = useState([]);
  const [directoryFilter, setDirectoryFilter] = useState('ALL');
  const [refreshing, setRefreshing] = useState(false);
  const [loadingPlaces, setLoadingPlaces] = useState(false);
  const [placesError, setPlacesError] = useState(null);

  // Real-life GPS State
  const [realGpsCoords, setRealGpsCoords] = useState(reduxGps || null);
  const [gpsStatus, setGpsStatus] = useState(reduxGps ? 'ACQUIRED' : 'IDLE'); // IDLE, LOCATING, ACQUIRED, IP_FALLBACK, DENIED, GPS_DISABLED
  const [gpsErrorMsg, setGpsErrorMsg] = useState(null);
  const [realAddress, setRealAddress] = useState(reduxGps?.localityName || null);
  const [searchCenter, setSearchCenter] = useState(null);

  const centerLat = searchCenter?.latitude || realGpsCoords?.latitude || selectedLocality?.centerLatitude || null;
  const centerLon = searchCenter?.longitude || realGpsCoords?.longitude || selectedLocality?.centerLongitude || null;

  const isSharingRef = useRef(isSharingLocation);
  isSharingRef.current = isSharingLocation;

  const centerRef = useRef({ lat: centerLat, lon: centerLon });
  centerRef.current = { lat: centerLat, lon: centerLon };

  const userRef = useRef(user);
  userRef.current = user;

  const localityRef = useRef(selectedLocality);
  localityRef.current = selectedLocality;

  const realGpsRef = useRef(realGpsCoords);
  realGpsRef.current = realGpsCoords;

  const lastPlacesCenterRef = useRef(null);
  const placesInFlightRef = useRef(false);

  // Request actual GPS location
  const acquireRealGps = useCallback(async () => {
    try {
      setGpsStatus('LOCATING');
      setGpsErrorMsg(null);
      setSearchCenter(null);

      const pos = await locationService.getCurrentPosition({ allowIpFallback: true });
      const coords = {
        latitude: pos.latitude,
        longitude: pos.longitude,
        accuracy: pos.accuracy,
        localityName: pos.localityName,
        source: pos.source,
        status: pos.status
      };

      setRealGpsCoords(coords);
      setRealAddress(pos.localityName);
      dispatch(setLiveGpsLocation(coords));

      if (pos.status === LOCATION_STATUS.GRANTED) {
        setGpsStatus('ACQUIRED');
      } else if (pos.status === LOCATION_STATUS.GPS_DISABLED) {
        setGpsStatus('GPS_DISABLED');
        setGpsErrorMsg(pos.permissionWarning || 'Device GPS is turned off. Showing network-estimated area.');
      } else if (pos.status === LOCATION_STATUS.DENIED) {
        setGpsStatus('DENIED');
        setGpsErrorMsg(pos.permissionWarning || 'GPS permission denied. Showing network-estimated area.');
      } else {
        setGpsStatus('IP_FALLBACK');
      }

      if (isSharingRef.current) {
        mapApi.shareLocation(pos.latitude, pos.longitude, 15).catch(() => {});
      }
    } catch (err) {
      console.warn('[MapScreen] GPS acquire error:', err?.message);
      setGpsStatus(err?.status === LOCATION_STATUS.GPS_DISABLED ? 'GPS_DISABLED' : 'DENIED');
      setGpsErrorMsg(err?.message || 'Unable to access GPS. Using selected locality coordinates.');
    }
  }, [dispatch]);

  // Acquire GPS on mount and subscribe to significant movements (> ~35m) to avoid GPS jitter loops
  useEffect(() => {
    acquireRealGps();
    let stopWatch = null;
    let mounted = true;

    locationService
      .watchPosition(
        async (update) => {
          if (!mounted) return;
          setRealGpsCoords((prev) => {
            const movedEnough =
              !prev ||
              Math.abs((prev.latitude || 0) - update.latitude) > 0.0003 ||
              Math.abs((prev.longitude || 0) - update.longitude) > 0.0003;
            if (!movedEnough) return prev;
            return {
              ...prev,
              latitude: update.latitude,
              longitude: update.longitude,
              accuracy: update.accuracy,
              source: update.source
            };
          });
          setGpsStatus('ACQUIRED');
          setGpsErrorMsg(null);

          if (isSharingRef.current) {
            mapApi.shareLocation(update.latitude, update.longitude, 15).catch(() => {});
          }
        },
        () => {}
      )
      .then((unsub) => {
        stopWatch = unsub;
      });

    return () => {
      mounted = false;
      if (typeof stopWatch === 'function') {
        stopWatch();
      }
    };
  }, [acquireRealGps]);

  // Fetch nearby emergency places ONLY on significant center change (> ~500m) or explicit refresh
  const loadPlacesIfNeeded = useCallback(
    async (overrideCenter = null, force = false) => {
      const targetLat = overrideCenter?.latitude ?? centerRef.current.lat;
      const targetLon = overrideCenter?.longitude ?? centerRef.current.lon;
      const radiusKm = overrideCenter?.radiusKm || 20;

      if (targetLat == null || targetLon == null) return;

      const prev = lastPlacesCenterRef.current;
      const movedSignificantly =
        !prev ||
        Math.abs(prev.lat - targetLat) > 0.0045 ||
        Math.abs(prev.lon - targetLon) > 0.0045 ||
        prev.radiusKm !== radiusKm;

      if (!force && !movedSignificantly) {
        return;
      }
      if (placesInFlightRef.current) return;

      placesInFlightRef.current = true;
      try {
        setLoadingPlaces(true);
        setPlacesError(null);

        const placesData = await mapApi.getNearbyPlaces({
          latitude: targetLat,
          longitude: targetLon,
          category: 'ALL',
          radiusKm
        });

        const placesList = Array.isArray(placesData?.places) ? placesData.places : [];
        setEmergencyPlaces(placesList);
        lastPlacesCenterRef.current = { lat: targetLat, lon: targetLon, radiusKm };

        // Derive police stations directly without redundant Overpass call
        const derivedPolice = placesList.filter((p) => p.category === 'POLICE');
        dispatch(setPoliceStations(derivedPolice));
      } catch (e) {
        console.warn('[MapScreen] Error fetching nearby places:', e?.message || e);
        setPlacesError(e?.message || 'Could not load nearby emergency services.');
        try {
          const psData = await mapApi.getPoliceStations({
            latitude: targetLat,
            longitude: targetLon,
            localityCode: realGpsRef.current ? 'LIVE_GPS' : localityRef.current?.areaCode
          });
          if (psData?.policeStations) {
            dispatch(setPoliceStations(psData.policeStations));
          }
        } catch (psErr) {}
      } finally {
        placesInFlightRef.current = false;
        setLoadingPlaces(false);
      }
    },
    [dispatch]
  );

  // Fast silent live telemetry (SOS markers, nearby responders, sharing toggle) without resetting places or map
  const loadLiveTelemetry = useCallback(async () => {
    const { lat, lon } = centerRef.current;
    try {
      if (lat != null && lon != null) {
        const usersData = await mapApi.getNearbyUsers(lat, lon, 500);
        if (usersData?.users) {
          dispatch(setNearbyUsers(usersData.users));
        }
      }

      const validLocalityId =
        userRef.current?.locality?._id || userRef.current?.locality || localityRef.current?._id;
      const sosMarkers = await mapApi.getActiveSosMarkers(validLocalityId);
      setActiveSosList(Array.isArray(sosMarkers) ? sosMarkers : []);

      const statusRes = await mapApi.getSharingStatus();
      if (statusRes && typeof statusRes.isEnabled === 'boolean') {
        dispatch(setLocationSharing(statusRes.isEnabled));
      }
    } catch (err) {
      console.warn('[MapScreen] Telemetry refresh warning:', err?.message || err);
    } finally {
      setRefreshing(false);
    }
  }, [dispatch]);

  const loadData = useCallback(
    async (overrideCenter = null, forcePlaces = true) => {
      await Promise.all([loadPlacesIfNeeded(overrideCenter, forcePlaces), loadLiveTelemetry()]);
    },
    [loadPlacesIfNeeded, loadLiveTelemetry]
  );

  // Trigger places check when coordinate grid actually shifts meaningfully
  useEffect(() => {
    if (centerLat != null && centerLon != null) {
      loadPlacesIfNeeded(searchCenter, false);
    }
  }, [centerLat, centerLon, searchCenter, loadPlacesIfNeeded]);

  // Run socket listeners + calm 30s live telemetry ONLY while MapScreen is focused
  useEffect(() => {
    if (!isFocused) return;

    loadLiveTelemetry();
    chatSocket.connect();
    const unsubSosCreated = chatSocket.on('sos_created', loadLiveTelemetry);
    const unsubStaffSos = chatSocket.on('sos_staff_created', loadLiveTelemetry);
    const unsubSosStatus = chatSocket.on('sos_status_updated', loadLiveTelemetry);

    const interval = setInterval(loadLiveTelemetry, 30000);
    return () => {
      clearInterval(interval);
      unsubSosCreated();
      unsubStaffSos();
      unsubSosStatus();
    };
  }, [isFocused, loadLiveTelemetry]);

  const onRefresh = () => {
    setRefreshing(true);
    loadData(searchCenter, true);
  };

  const handleSearchArea = (areaCenter) => {
    setSearchCenter(areaCenter);
    loadData(areaCenter, true);
  };

  const handleToggleSharing = async () => {
    try {
      if (isSharingLocation) {
        await mapApi.revokeLocation();
        dispatch(setLocationSharing(false));
        Alert.alert('Location Revoked', 'Your location is no longer visible to nearby community members.');
      } else {
        const shareLat = realGpsCoords?.latitude || centerLat;
        const shareLon = realGpsCoords?.longitude || centerLon;
        await mapApi.shareLocation(shareLat, shareLon, 15);
        dispatch(setLocationSharing(true));
        Alert.alert(
          'Nearby Sharing Active',
          'Your approximate location (~100m grid) is now visible to verified responders within 500m for 15 minutes.'
        );
      }
      loadData();
    } catch (err) {
      Alert.alert('Sharing Error', err?.message || 'Failed to update location sharing status.');
    }
  };

  const openGoogleMapsDirections = (station) => {
    const url =
      Platform.OS === 'ios'
        ? `http://maps.apple.com/?daddr=${station.latitude},${station.longitude}&q=${encodeURIComponent(station.name || 'Emergency Facility')}`
        : station.directionsUrl ||
          `https://www.google.com/maps/dir/?api=1&destination=${station.latitude},${station.longitude}`;
    Linking.openURL(url).catch(() =>
      Alert.alert('Navigation Unavailable', 'Could not open Maps application on this device.')
    );
  };

  const dialNumber = (phone) => {
    const num = phone || '112';
    Linking.openURL(`tel:${num}`).catch(() =>
      Alert.alert('Dialer Unavailable', `Please dial ${num} directly from your phone.`)
    );
  };

  const displayFacilities =
    emergencyPlaces.length > 0
      ? emergencyPlaces
      : policeStations.map((ps) => ({ ...ps, category: 'POLICE' }));

  const filteredDirectory = displayFacilities.filter(
    (p) => directoryFilter === 'ALL' || p.category === directoryFilter
  );

  const policeCount = displayFacilities.filter((p) => p.category === 'POLICE').length;

  return (
    <AppBackground>
      <SafeAreaView style={styles.container} edges={['top']}>
        <Emergency112Bar />

      <ScrollView
        contentContainerStyle={{ padding: spacing.base, paddingBottom: 40 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      >
        {/* Unified GPS & Area Summary Header */}
        <AppCard style={[styles.summaryCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <View style={styles.summaryTopRow}>
            <View style={{ flex: 1, marginRight: 8 }}>
              <TouchableOpacity
                onPress={() => navigation.navigate('LocalitySelect')}
                style={styles.localityPicker}
              >
                <Text style={{ fontSize: 18 }}>📍</Text>
                <Text
                  style={[typography.h3, { color: colors.textPrimary, marginLeft: 6, flexShrink: 1 }]}
                  numberOfLines={1}
                >
                  {realAddress || selectedLocality?.name || 'Locating your area...'}
                </Text>
                <Text style={{ fontSize: 14, color: colors.textMuted }}> ▾</Text>
              </TouchableOpacity>
              <Text style={[typography.caption, { color: colors.textSecondary, marginTop: 3 }]}>
                {gpsStatus === 'ACQUIRED'
                  ? '🟢 Live Device GPS Active'
                  : gpsStatus === 'LOCATING'
                  ? '⏳ Acquiring Live GPS...'
                  : gpsStatus === 'IP_FALLBACK'
                  ? '🟢 Network Location Active'
                  : gpsStatus === 'GPS_DISABLED'
                  ? '⚠️ Device GPS Turned Off'
                  : '⚠️ Location Permission Needed'}
                {centerLat != null && centerLon != null ? ` • 500m Perimeter` : ''}
              </Text>
              {gpsErrorMsg ? (
                <Text style={[typography.caption, { color: colors.emergency, marginTop: 3 }]}>
                  {gpsErrorMsg}
                </Text>
              ) : null}
            </View>

            <View style={{ flexDirection: 'row', gap: 6 }}>
              {(gpsStatus === 'DENIED' || gpsStatus === 'GPS_DISABLED') && Platform.OS !== 'web' && (
                <TouchableOpacity
                  onPress={() => Linking.openSettings()}
                  style={[styles.gpsActionBtn, { backgroundColor: colors.emergency }]}
                >
                  <Text style={{ color: '#FFFFFF', fontWeight: '700', fontSize: 12 }}>Settings</Text>
                </TouchableOpacity>
              )}
              <TouchableOpacity
                onPress={acquireRealGps}
                style={[styles.gpsActionBtn, { backgroundColor: colors.primary }]}
                accessibilityLabel="Detect my GPS location"
              >
                <Text style={{ color: '#FFFFFF', fontWeight: '700', fontSize: 12 }}>🎯 Locate</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={onRefresh}
                style={[styles.gpsActionBtn, { backgroundColor: colors.surfaceSecondary, borderWidth: 1, borderColor: colors.border }]}
                accessibilityLabel="Refresh nearby places"
              >
                <Text style={{ color: colors.textPrimary, fontWeight: '700', fontSize: 12 }}>🔄</Text>
              </TouchableOpacity>
            </View>
          </View>

          <View style={styles.statsRow}>
            <View style={[styles.statBadge, { backgroundColor: colors.primaryLight, borderColor: colors.primary + '33' }]}>
              <Text style={[styles.statCount, { color: colors.primary }]}>👮 {policeCount}</Text>
              <Text style={[styles.statLabel, { color: colors.primary }]}>Police</Text>
            </View>
            <View style={[styles.statBadge, { backgroundColor: colors.emergencyBg, borderColor: colors.emergency + '33' }]}>
              <Text style={[styles.statCount, { color: colors.emergency }]}>🚨 {activeSosList.length}</Text>
              <Text style={[styles.statLabel, { color: colors.emergency }]}>Active SOS</Text>
            </View>
            <View style={[styles.statBadge, { backgroundColor: colors.successBg, borderColor: colors.success + '33' }]}>
              <Text style={[styles.statCount, { color: colors.success }]}>👥 {nearbyUsers.length}</Text>
              <Text style={[styles.statLabel, { color: colors.success }]}>Helpers</Text>
            </View>
          </View>
        </AppCard>

        {/* Interactive Live Map Component */}
        <LiveMapView
          userLocation={
            centerLat != null && centerLon != null
              ? {
                  latitude: realGpsCoords?.latitude ?? centerLat,
                  longitude: realGpsCoords?.longitude ?? centerLon
                }
              : null
          }
          focusLocation={searchCenter}
          places={emergencyPlaces}
          policeStations={policeStations}
          nearbyUsers={nearbyUsers}
          activeSosMarkers={activeSosList}
          isSharingLocation={isSharingLocation}
          isLoadingPlaces={loadingPlaces}
          placesError={placesError}
          onFilterChange={(f) => {
            if (['ALL', 'POLICE', 'HOSPITAL', 'FIRE', 'EMERGENCY'].includes(f)) {
              setDirectoryFilter(f);
            }
          }}
          onToggleSharing={handleToggleSharing}
          onRefresh={onRefresh}
          onRecenterGps={acquireRealGps}
          onSearchArea={handleSearchArea}
          onSelectSos={(sos) => navigation.navigate('SOSTab', { alertId: sos.id })}
        />

        {/* External Google Maps Button */}
        <TouchableOpacity
          style={[styles.externalMapBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
          onPress={() => {
            if (centerLat == null || centerLon == null) {
              Alert.alert('Location Needed', 'Waiting for live GPS location before opening Google Maps.');
              return;
            }
            const extUrl = `https://www.google.com/maps/search/police+and+hospital/@${centerLat},${centerLon},15z`;
            Linking.openURL(extUrl);
          }}
        >
          <Text style={{ fontSize: 16 }}>🗺️</Text>
          <Text style={[typography.subtitle, { color: colors.primary, marginLeft: 8 }]}>
            Open Area & Facilities in Google Maps
          </Text>
          <Text style={{ color: colors.textMuted, fontSize: 16, marginLeft: 'auto' }}>›</Text>
        </TouchableOpacity>

        {/* Verified Emergency Places Directory */}
        <View style={styles.sectionTitleRow}>
          <Text style={[typography.h3, { color: colors.textPrimary }]}>
            Nearby {directoryFilter === 'ALL' ? 'Emergency Services' : directoryFilter.charAt(0) + directoryFilter.slice(1).toLowerCase()}
          </Text>
          <Text style={[typography.caption, { color: colors.textSecondary, fontWeight: '600' }]}>
            {filteredDirectory.length} found
          </Text>
        </View>

        {filteredDirectory.length === 0 ? (
          <AppCard style={[styles.stationCard, { borderColor: colors.border, alignItems: 'center' }]}>
            <Text style={{ fontSize: 28, marginBottom: 6 }}>📍</Text>
            <Text style={[typography.subtitle, { color: colors.textPrimary }]}>
              {loadingPlaces ? 'Searching nearby emergency services...' : 'No Facilities Found in This Filter'}
            </Text>
            <Text style={[typography.caption, { color: colors.textSecondary, textAlign: 'center', marginTop: 4 }]}>
              {placesError || 'Try switching categories, tapping Refresh, or panning the map.'}
            </Text>
          </AppCard>
        ) : (
          filteredDirectory.map((station) => {
            const isHospital = station.category === 'HOSPITAL';
            const isFire = station.category === 'FIRE';
            const isEmerg = station.category === 'EMERGENCY';
            const catEmoji = isHospital ? '🏥' : isFire ? '🚒' : isEmerg ? '🆘' : '👮';
            const catBg = isHospital ? '#D1FAE5' : isFire ? '#FDE68A' : isEmerg ? '#FECDD3' : '#DBEAFE';

            return (
              <AppCard
                key={station.id || station.stationId || station._id}
                style={[styles.stationCard, { borderColor: colors.border }]}
              >
                <View style={styles.stationTop}>
                  <View style={[styles.stationIconBox, { backgroundColor: catBg }]}>
                    <Text style={{ fontSize: 20 }}>{catEmoji}</Text>
                  </View>
                  <View style={{ flex: 1, marginLeft: 12 }}>
                    <Text style={[typography.subtitle, { color: colors.textPrimary, fontWeight: '700' }]}>
                      {station.name}
                    </Text>
                    <Text style={[typography.caption, { color: colors.textSecondary, marginTop: 2 }]}>
                      {station.address}
                    </Text>
                    <View style={styles.stationMetaRow}>
                      <Text style={[styles.distancePill, { backgroundColor: colors.surfaceSecondary, color: colors.textPrimary }]}>
                        📍 {station.distanceKm !== null && station.distanceKm !== undefined ? `${station.distanceKm} km away` : 'Nearby'}
                      </Text>
                      {station.phone && (
                        <Text style={[styles.distancePill, { backgroundColor: colors.successBg, color: colors.success, marginLeft: 6 }]}>
                          📞 {station.phone}
                        </Text>
                      )}
                    </View>
                  </View>
                </View>

                <View style={styles.stationActionRow}>
                  <AppButton
                    title={`Call ${station.phone || '112'}`}
                    variant="outline"
                    size="sm"
                    onPress={() => dialNumber(station.phone)}
                    style={{ flex: 1, marginRight: 8 }}
                  />
                  <AppButton
                    title="🗺️ Directions"
                    variant="primary"
                    size="sm"
                    onPress={() => openGoogleMapsDirections(station)}
                    style={{ flex: 1 }}
                  />
                </View>

                <Text style={[typography.caption, { color: colors.textMuted, fontSize: 10, marginTop: 6 }]}>
                  Source: {station.dataSource || 'OpenStreetMap Live Directory'} • Call 112 in emergencies.
                </Text>
              </AppCard>
            );
          })
        )}

        {/* Active SOS Alerts Section (Prioritized for Moderators & Police) */}
        {activeSosList.length > 0 && (
          <View style={{ marginTop: 16 }}>
            <View style={styles.sectionTitleRow}>
              <Text style={[typography.h3, { color: colors.emergency }]}>
                {['MODERATOR', 'POLICE_ADMIN'].includes(user?.role)
                  ? '🚨 Active SOS Locations (Staff Monitor)'
                  : '🚨 Active Emergency SOS in Area'}
              </Text>
              <Text style={[typography.caption, { color: colors.emergency, fontWeight: '700' }]}>
                {activeSosList.length} Active
              </Text>
            </View>

            {activeSosList.map((sos) => {
              const sosLat = sos.latitude ?? sos.approximateLatitude;
              const sosLon = sos.longitude ?? sos.approximateLongitude;
              return (
                <AppCard
                  key={sos.id}
                  style={[styles.sosCard, { backgroundColor: colors.emergencyBg, borderColor: colors.emergency }]}
                >
                  <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                    <Text style={{ fontSize: 24, marginRight: 10 }}>🚨</Text>
                    <View style={{ flex: 1 }}>
                      <Text style={[typography.subtitle, { color: colors.emergency, fontWeight: '700' }]}>
                        {sos.emergencyType} • {sos.status}
                      </Text>
                      {sos.senderName && (
                        <Text style={[typography.caption, { color: colors.textPrimary, fontWeight: '700', marginTop: 2 }]}>
                          Citizen: {sos.senderName} ({sos.localityName || 'Ward'})
                        </Text>
                      )}
                      <Text style={[typography.caption, { color: colors.textSecondary, marginTop: 2 }]}>
                        {sos.isPreciseLocation ? 'Exact GPS' : 'Approx'}: {sosLat?.toFixed(4)}°N, {sosLon?.toFixed(4)}°E • {sos.address}
                      </Text>
                    </View>
                  </View>

                  <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
                    {sosLat != null && sosLon != null && (
                      <AppButton
                        title="📍 Locate on Map"
                        variant="outline"
                        size="sm"
                        onPress={() => setSearchCenter({ latitude: sosLat, longitude: sosLon, radiusKm: 10 })}
                        style={{ flex: 1 }}
                      />
                    )}
                    {sosLat != null && sosLon != null && (
                      <AppButton
                        title="🗺️ Directions"
                        variant="primary"
                        size="sm"
                        onPress={() =>
                          openGoogleMapsDirections({
                            latitude: sosLat,
                            longitude: sosLon,
                            name: `SOS ${sos.senderName || ''}`,
                            directionsUrl: sos.directionsUrl
                          })
                        }
                        style={{ flex: 1 }}
                      />
                    )}
                    <AppButton
                      title="Respond"
                      variant="danger"
                      size="sm"
                      onPress={() => navigation.navigate('SOSTab', { alertId: sos.id })}
                      style={{ flex: 1 }}
                    />
                  </View>
                </AppCard>
              );
            })}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
    </AppBackground>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  summaryCard: {
    padding: 14,
    borderWidth: 1,
    marginBottom: 10
  },
  summaryTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between'
  },
  gpsActionBtn: {
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 8
  },
  localityPicker: {
    flexDirection: 'row',
    alignItems: 'center'
  },
  statsRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 12
  },
  statBadge: {
    flex: 1,
    paddingVertical: 8,
    paddingHorizontal: 6,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center'
  },
  statCount: { fontSize: 15, fontWeight: '800' },
  statLabel: { fontSize: 11, fontWeight: '600', marginTop: 2 },
  externalMapBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
    marginVertical: 10
  },
  dirPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 14,
    backgroundColor: 'rgba(139, 92, 246, 0.16)'
  },
  dirPillText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#C8BFE6'
  },
  sectionTitleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 16,
    marginBottom: 10
  },
  stationCard: {
    marginBottom: 12,
    padding: 14,
    borderWidth: 1
  },
  stationTop: {
    flexDirection: 'row',
    alignItems: 'flex-start'
  },
  stationIconBox: {
    width: 40,
    height: 40,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center'
  },
  stationMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 6
  },
  distancePill: {
    fontSize: 11,
    fontWeight: '600',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 4
  },
  stationActionRow: {
    flexDirection: 'row',
    marginTop: 12
  },
  sosCard: {
    marginBottom: 10,
    borderWidth: 1.5,
    padding: 12
  }
});

export default MapScreen;
