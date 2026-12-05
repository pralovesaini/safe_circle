import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  StyleSheet,
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  TextInput,
  Linking,
  Alert,
  Modal,
  ActivityIndicator
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { useSelector, useDispatch } from 'react-redux';
import { useIsFocused } from '@react-navigation/native';
import { useTheme } from '../../theme/ThemeContext.js';
import { AppBackground } from '../../components/AppBackground.js';
import { AppButton } from '../../components/AppButton.js';
import { AppCard } from '../../components/AppCard.js';
// Omit .js so Metro selects LiveMapView.native.js on iOS/Android and LiveMapView.js on Web
import { LiveMapView } from '../../components/LiveMapView';
import { Emergency112Bar } from '../../components/Emergency112Bar.js';
import { sosApi } from '../../services/sosApi.js';
import { mapApi } from '../../services/mapApi.js';
import { locationService } from '../../services/locationService.js';
import { setLiveGpsLocation } from '../../redux/slices/localitySlice.js';
import {
  setCurrentAlert,
  setConversationMessages,
  addConversationMessage,
  setNearbyUsers,
  setPoliceStations,
  setLocationSharing,
  clearCurrentAlert
} from '../../redux/slices/sosSlice.js';

const EMERGENCY_TYPES = [
  { id: 'PHYSICAL_SAFETY', label: 'Physical Threat / Danger', icon: '🚨' },
  { id: 'MEDICAL', label: 'Medical Emergency', icon: '🏥' },
  { id: 'ACCIDENT', label: 'Road / Vehicle Accident', icon: '🚗' },
  { id: 'FIRE', label: 'Fire Outbreak', icon: '🔥' },
  { id: 'HARASSMENT', label: 'Harassment / Stalking', icon: '⚠️' },
  { id: 'OTHER', label: 'Other Urgent Danger', icon: '🆘' }
];

export const SOSScreen = ({ navigation, route }) => {
  const { colors, typography, spacing } = useTheme();
  const isFocused = useIsFocused();
  const insets = useSafeAreaInsets();
  const dispatch = useDispatch();

  const user = useSelector((state) => state.auth.user);
  const selectedLocality = useSelector(
    (state) => state.locality.selectedLocality || state.locality.currentLocality || state.auth.user?.locality
  );
  const liveGpsLocation = useSelector((state) => state.locality.liveGpsLocation);
  const currentAlert = useSelector((state) => state.sos.currentAlert);
  const conversationMessages = useSelector((state) => state.sos.conversation.messages);
  const nearbyUsers = useSelector((state) => state.sos.nearbyUsers);
  const policeStations = useSelector((state) => state.sos.policeStations);
  const isSharingLocation = useSelector((state) => state.sos.isSharingLocation);

  const [activeTab, setActiveTab] = useState('SOS'); // 'SOS' or 'MAP'
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [selectedType, setSelectedType] = useState('PHYSICAL_SAFETY');
  const [isPreciseLocation, setIsPreciseLocation] = useState(true);
  const [triggering, setTriggering] = useState(false);
  const [inputText, setInputText] = useState('');
  const [sendingMsg, setSendingMsg] = useState(false);
  const [responding, setResponding] = useState(false);
  const [emergencyPlaces, setEmergencyPlaces] = useState([]);
  const [loadingPlaces, setLoadingPlaces] = useState(false);
  const [gpsCoords, setGpsCoords] = useState(liveGpsLocation || null);

  const activeLat = gpsCoords?.latitude || liveGpsLocation?.latitude || selectedLocality?.centerLatitude || null;
  const activeLon = gpsCoords?.longitude || liveGpsLocation?.longitude || selectedLocality?.centerLongitude || null;

  const coordsRef = useRef({ lat: activeLat, lon: activeLon });
  coordsRef.current = { lat: activeLat, lon: activeLon };

  const currentAlertRef = useRef(currentAlert);
  currentAlertRef.current = currentAlert;

  const userRef = useRef(user);
  userRef.current = user;

  const lastPlacesCenterRef = useRef(null);
  const placesInFlightRef = useRef(false);

  const acquireGps = useCallback(async () => {
    try {
      const pos = await locationService.getCurrentPosition({ allowIpFallback: true });
      const coords = {
        latitude: pos.latitude,
        longitude: pos.longitude,
        accuracy: pos.accuracy,
        localityName: pos.localityName,
        source: pos.source,
        status: pos.status
      };
      setGpsCoords(coords);
      dispatch(setLiveGpsLocation(coords));
      return coords;
    } catch (e) {
      return null;
    }
  }, [dispatch]);

  const loadPlacesIfNeeded = useCallback(
    async (force = false) => {
      const { lat, lon } = coordsRef.current;
      if (lat == null || lon == null) return;

      const prev = lastPlacesCenterRef.current;
      const moved =
        !prev || Math.abs(prev.lat - lat) > 0.0045 || Math.abs(prev.lon - lon) > 0.0045;
      if (!force && !moved) return;
      if (placesInFlightRef.current) return;

      placesInFlightRef.current = true;
      try {
        setLoadingPlaces(true);
        const placesData = await mapApi.getNearbyPlaces({
          latitude: lat,
          longitude: lon,
          category: 'ALL'
        });
        const list = Array.isArray(placesData?.places) ? placesData.places : [];
        setEmergencyPlaces(list);
        lastPlacesCenterRef.current = { lat, lon };
        dispatch(setPoliceStations(list.filter((p) => p.category === 'POLICE')));
      } catch (e) {
        // Non-blocking fallback
      } finally {
        placesInFlightRef.current = false;
        setLoadingPlaces(false);
      }
    },
    [dispatch]
  );

  const loadSosTelemetry = useCallback(async () => {
    try {
      const { lat, lon } = coordsRef.current;
      if (lat != null && lon != null) {
        const usersData = await mapApi.getNearbyUsers(lat, lon, 500);
        if (usersData?.users) {
          dispatch(setNearbyUsers(usersData.users));
        }
      }

      const sharingStatus = await mapApi.getSharingStatus();
      dispatch(setLocationSharing(!!sharingStatus?.isEnabled));

      const activeList = await sosApi.getActiveSosAlerts();
      if (activeList.length > 0 && !currentAlertRef.current) {
        const u = userRef.current;
        const myAlert =
          activeList.find((a) => a.sender?._id === u?._id || a.sender === u?._id) || activeList[0];
        if (myAlert) {
          dispatch(setCurrentAlert(myAlert));
        }
      }
    } catch (e) {
      // Non-blocking background refresh
    }
  }, [dispatch]);

  const loadMapAndActiveAlerts = useCallback(async () => {
    await Promise.all([loadPlacesIfNeeded(true), loadSosTelemetry()]);
  }, [loadPlacesIfNeeded, loadSosTelemetry]);

  useEffect(() => {
    acquireGps();
  }, [acquireGps]);

  // Fetch places ONLY when SOS screen's MAP tab is open and active coordinates changed > ~500m
  useEffect(() => {
    if (isFocused && activeTab === 'MAP' && activeLat != null && activeLon != null) {
      loadPlacesIfNeeded(false);
    }
  }, [isFocused, activeTab, activeLat, activeLon, loadPlacesIfNeeded]);

  // Poll SOS status calmly (30s) ONLY while SOSScreen is focused
  useEffect(() => {
    if (!isFocused) return;
    loadSosTelemetry();
    const interval = setInterval(loadSosTelemetry, 30000);
    return () => clearInterval(interval);
  }, [isFocused, loadSosTelemetry]);

  // Poll conversation if alert is active
  useEffect(() => {
    let msgInterval;
    if (currentAlert?._id) {
      loadConversation(currentAlert._id);
      msgInterval = setInterval(() => loadConversation(currentAlert._id), 4000);
    }
    return () => clearInterval(msgInterval);
  }, [currentAlert?._id]);

  const loadConversation = async (alertId) => {
    try {
      const data = await sosApi.getSosConversation(alertId);
      if (data?.messages) {
        dispatch(setConversationMessages(data.messages));
      }
      if (data?.alert) {
        dispatch(setCurrentAlert(data.alert));
      }
    } catch (e) {
      // Access error or alert closed
    }
  };

  useEffect(() => {
    if (route?.params?.openConfirm && !currentAlert) {
      setActiveTab('SOS');
      setShowConfirmModal(true);
      navigation.setParams({ openConfirm: false });
    }
  }, [route?.params?.openConfirm, currentAlert, navigation]);

  // Trigger SOS alert immediately with non-blocking GPS lookup (max 2s cap)
  const handleTriggerSos = async () => {
    if (triggering) return;
    setTriggering(true);
    setShowConfirmModal(false);
    try {
      let lat = activeLat;
      let lon = activeLon;

      if (isPreciseLocation) {
        try {
          const fresh = await Promise.race([
            acquireGps(),
            new Promise((resolve) => setTimeout(() => resolve(null), 2000))
          ]);
          if (fresh?.latitude && fresh?.longitude) {
            lat = fresh.latitude;
            lon = fresh.longitude;
          }
        } catch (e) {}
      }

      const validLocalityId =
        (user?.locality?._id || user?.locality) ||
        (selectedLocality?._id && selectedLocality._id !== 'real_gps_loc' ? selectedLocality._id : undefined);

      const result = await sosApi.createSosAlert({
        latitude: isPreciseLocation ? lat : null,
        longitude: isPreciseLocation ? lon : null,
        emergencyType: selectedType,
        isPreciseLocationAvailable: isPreciseLocation && lat != null && lon != null,
        localityId: validLocalityId
      });

      if (result?.alert) {
        dispatch(setCurrentAlert(result.alert));
        Alert.alert(
          'SOS Alert Broadcasted',
          'Emergency alert confirmed by server. Trusted contacts and nearby verified responders have been alerted.'
        );
      }
    } catch (err) {
      Alert.alert('SOS Activation Failed', err?.message || 'Could not broadcast SOS. Please dial 112 directly.');
    } finally {
      setTriggering(false);
    }
  };

  // Responder acknowledges alert
  const handleRespond = async () => {
    if (!currentAlert?._id) return;
    setResponding(true);
    try {
      const updated = await sosApi.respondToSos(currentAlert._id, {
        notes: 'Responding from mobile app to offer immediate help.'
      });
      dispatch(setCurrentAlert(updated));
      loadConversation(currentAlert._id);
      Alert.alert('Volunteered', 'You have joined this emergency conversation as an authorized responder.');
    } catch (err) {
      Alert.alert('Response Error', err.message);
    } finally {
      setResponding(false);
    }
  };

  // Post message in dedicated SOS chat
  const handleSendMessage = async () => {
    if (!inputText.trim() || !currentAlert?._id) return;
    setSendingMsg(true);
    try {
      const msg = await sosApi.postSosMessage(currentAlert._id, inputText);
      setInputText('');
      dispatch(addConversationMessage(msg));
    } catch (err) {
      Alert.alert('Message Failed', err.message);
    } finally {
      setSendingMsg(false);
    }
  };

  // Close SOS
  const handleCloseSos = () => {
    Alert.alert(
      'Resolve Emergency',
      'Are you sure you want to mark this emergency alert as CLOSED?',
      [
        { text: 'Keep Active', style: 'cancel' },
        {
          text: 'Close SOS',
          style: 'destructive',
          onPress: async () => {
            try {
              await sosApi.closeSos(currentAlert._id, 'Assistance received / Situation under control.');
              dispatch(clearCurrentAlert());
              Alert.alert('SOS Closed', 'The emergency incident has been resolved.');
            } catch (err) {
              Alert.alert('Error', err.message);
            }
          }
        }
      ]
    );
  };

  // Cancel SOS
  const handleCancelSos = () => {
    Alert.alert(
      'Cancel SOS Alert',
      'Cancel this alert if triggered accidentally?',
      [
        { text: 'Keep Active', style: 'cancel' },
        {
          text: 'Yes, Cancel',
          style: 'destructive',
          onPress: async () => {
            try {
              await sosApi.cancelSos(currentAlert._id, 'Accidental activation by citizen.');
              dispatch(clearCurrentAlert());
              Alert.alert('SOS Cancelled', 'The emergency alert has been cancelled.');
            } catch (err) {
              Alert.alert('Error', err.message);
            }
          }
        }
      ]
    );
  };

  // Toggle Live Location Sharing
  const handleToggleSharing = async () => {
    try {
      if (isSharingLocation) {
        await mapApi.revokeLocation();
        dispatch(setLocationSharing(false));
        Alert.alert('Sharing Revoked', 'Live location sharing disabled. Your coordinates are no longer visible.');
      } else {
        const fresh = await acquireGps();
        const lat = fresh?.latitude || activeLat;
        const lon = fresh?.longitude || activeLon;
        await mapApi.shareLocation(lat, lon, 15);
        dispatch(setLocationSharing(true));
        Alert.alert(
          'Location Sharing Enabled (15 min)',
          'Your approximate location (~100m) is now visible to nearby verified responders within 500m. You can revoke it anytime.'
        );
      }
      loadMapAndActiveAlerts();
    } catch (err) {
      Alert.alert('Error', err.message);
    }
  };

  const isSender = currentAlert?.sender?._id === user?._id || currentAlert?.sender === user?._id;
  const isResponder = currentAlert?.responders?.some(
    (r) => r.user?._id === user?._id || r.user === user?._id
  );

  return (
    <AppBackground>
      <View style={[styles.container, { paddingTop: Math.max(insets.top, 8) }]}>
        <Emergency112Bar />

        {/* Screen Mode Switcher Tabs */}
        <View style={[styles.tabBar, { backgroundColor: colors.surface, borderBottomColor: colors.border }]}>
        <TouchableOpacity
          style={[styles.tabBtn, activeTab === 'SOS' && { borderBottomColor: colors.emergency, borderBottomWidth: 3 }]}
          onPress={() => setActiveTab('SOS')}
        >
          <Text
            style={[
              typography.subtitle,
              { color: activeTab === 'SOS' ? colors.emergency : colors.textSecondary, fontWeight: '700' }
            ]}
          >
            🚨 Emergency SOS
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.tabBtn, activeTab === 'MAP' && { borderBottomColor: colors.primary, borderBottomWidth: 3 }]}
          onPress={() => setActiveTab('MAP')}
        >
          <Text
            style={[
              typography.subtitle,
              { color: activeTab === 'MAP' ? colors.primary : colors.textSecondary, fontWeight: '700' }
            ]}
          >
            🗺️ Nearby Live Map
          </Text>
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={{ padding: spacing.base, paddingBottom: 40 }}>
        {activeTab === 'MAP' ? (
          /* ================= MAP TAB ================= */
          <View>
            <Text style={[typography.h3, { color: colors.textPrimary, marginBottom: 4 }]}>
              Live Community Safety Map
            </Text>
            <Text style={[typography.caption, { color: colors.textSecondary, marginBottom: 8 }]}>
              Showing live emergency services & opted-in users near {gpsCoords?.localityName || selectedLocality?.name || 'your location'}.
            </Text>

            <LiveMapView
              userLocation={
                activeLat != null && activeLon != null
                  ? {
                      latitude: activeLat,
                      longitude: activeLon
                    }
                  : null
              }
              places={emergencyPlaces}
              policeStations={policeStations}
              nearbyUsers={nearbyUsers}
              activeSosMarkers={currentAlert ? [currentAlert] : []}
              isSharingLocation={isSharingLocation}
              isLoadingPlaces={loadingPlaces}
              onToggleSharing={handleToggleSharing}
              onRefresh={loadMapAndActiveAlerts}
              onRecenterGps={acquireGps}
              onSelectSos={() => setActiveTab('SOS')}
            />
          </View>
        ) : (
          /* ================= SOS TAB ================= */
          <View>
            {/* Active SOS Panel */}
            {currentAlert && currentAlert.status !== 'CLOSED' && currentAlert.status !== 'CANCELLED' ? (
              <AppCard style={[styles.activeSosCard, { borderColor: colors.emergency, backgroundColor: colors.emergencyBg }]}>
                {/* Emergency Header */}
                <View style={styles.activeHeaderRow}>
                  <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                    <Text style={{ fontSize: 26, marginRight: 8 }}>🚨</Text>
                    <View>
                      <Text style={[typography.h2, { color: colors.emergency }]}>
                        SOS ACTIVE ({currentAlert.status.replace(/_/g, ' ')})
                      </Text>
                      <Text style={[typography.caption, { color: colors.textSecondary }]}>
                        Type: {currentAlert.emergencyType} • Created at {new Date(currentAlert.createdAt).toLocaleTimeString()}
                      </Text>
                    </View>
                  </View>
                </View>

                {/* Default Emergency Message Box */}
                <View style={[styles.defaultMsgBox, { backgroundColor: colors.surface, borderColor: colors.emergency }]}>
                  <Text style={[typography.caption, { color: colors.emergency, fontWeight: '800' }]}>
                    OFFICIAL BROADCAST MESSAGE
                  </Text>
                  <Text style={[typography.body, { color: colors.textPrimary, marginTop: 4 }]}>
                    "{currentAlert.defaultMessage}"
                  </Text>
                  <Text style={[typography.caption, { color: colors.textMuted, marginTop: 4 }]}>
                    📍 Approximate Location: {currentAlert.approximateLocation?.address || 'Locality vicinity'}
                  </Text>
                  {currentAlert.mapPreviewUrl && (
                    <TouchableOpacity
                      onPress={() => Linking.openURL(currentAlert.mapPreviewUrl)}
                      style={{ marginTop: 6 }}
                    >
                      <Text style={{ color: colors.primary, fontWeight: '700', fontSize: 13 }}>
                        🗺️ View Google Maps Preview ›
                      </Text>
                    </TouchableOpacity>
                  )}
                </View>

                {/* Responders Count */}
                <View style={[styles.responderRow, { borderTopColor: colors.border }]}>
                  <Text style={[typography.subtitle, { color: colors.textPrimary }]}>
                    👥 Responders Active: {currentAlert.responders?.length || 0}
                  </Text>
                  {!isSender && !isResponder && (
                    <AppButton
                      title="🙋 Volunteer to Help"
                      variant="primary"
                      size="sm"
                      loading={responding}
                      onPress={handleRespond}
                    />
                  )}
                </View>

                {/* Dedicated SOS Emergency Conversation */}
                <Text style={[typography.subtitle, { color: colors.textPrimary, marginTop: 12, marginBottom: 4 }]}>
                  💬 Dedicated Emergency Conversation
                </Text>
                <View style={[styles.chatBox, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                  <ScrollView style={{ maxHeight: 180 }} nestedScrollEnabled>
                    {conversationMessages.map((m, idx) => {
                      const isSys = m.messageType === 'SYSTEM_UPDATE' || m.messageType === 'ALERT_BROADCAST';
                      return (
                        <View
                          key={m._id || idx}
                          style={[
                            styles.msgItem,
                            isSys
                              ? { backgroundColor: colors.emergencyBg, borderColor: colors.emergency + '55', borderWidth: 1 }
                              : m.isSender
                              ? { backgroundColor: colors.primaryLight, alignSelf: 'flex-end' }
                              : { backgroundColor: colors.surfaceSecondary, alignSelf: 'flex-start' }
                          ]}
                        >
                          <Text style={[typography.caption, { fontWeight: '700', color: colors.textSecondary }]}>
                            {m.sender?.fullName || 'System'}:
                          </Text>
                          <Text style={[typography.body, { color: colors.textPrimary, marginTop: 2 }]}>
                            {m.text}
                          </Text>
                        </View>
                      );
                    })}
                  </ScrollView>

                  {/* Message Input */}
                  <View style={styles.inputRow}>
                    <TextInput
                      style={[styles.chatInput, { borderColor: colors.border, color: colors.textPrimary, backgroundColor: colors.background }]}
                      placeholder="Type urgent update to responders..."
                      placeholderTextColor={colors.textMuted}
                      value={inputText}
                      onChangeText={setInputText}
                    />
                    <TouchableOpacity
                      style={[styles.sendBtn, { backgroundColor: colors.emergency }]}
                      onPress={handleSendMessage}
                      disabled={sendingMsg}
                    >
                      <Text style={{ color: '#FFFFFF', fontWeight: '700' }}>Send</Text>
                    </TouchableOpacity>
                  </View>
                </View>

                {/* Action Controls for Sender */}
                {isSender && (
                  <View style={styles.actionBtnRow}>
                    <AppButton
                      title="✅ Resolve / Close SOS"
                      variant="primary"
                      size="md"
                      onPress={handleCloseSos}
                      style={{ flex: 1, marginRight: 8 }}
                    />
                    <AppButton
                      title="Cancel Alert"
                      variant="outline"
                      size="md"
                      onPress={handleCancelSos}
                      style={{ flex: 1 }}
                    />
                  </View>
                )}
              </AppCard>
            ) : (
              /* Idle / Ready SOS Trigger Button */
              <View style={styles.triggerArea}>
                <Text style={[typography.h2, { color: colors.textPrimary, textAlign: 'center', marginBottom: 6 }]}>
                  Instant Emergency Assistance
                </Text>
                <Text
                  style={[
                    typography.body,
                    { color: colors.textSecondary, textAlign: 'center', marginBottom: 24, paddingHorizontal: 16 }
                  ]}
                >
                  Press the SOS button below in case of urgent physical danger, medical emergency, or accident.
                </Text>

                <View style={styles.sosHaloOuter}>
                  <TouchableOpacity
                    onPress={() => setShowConfirmModal(true)}
                    activeOpacity={0.85}
                    disabled={triggering}
                    accessibilityLabel="Activate Emergency SOS"
                  >
                    <LinearGradient
                      colors={colors.gradientDanger || ['#FF5C77', '#C81938']}
                      start={{ x: 0, y: 0 }}
                      end={{ x: 1, y: 1 }}
                      style={styles.bigSosButton}
                    >
                      {triggering ? (
                        <>
                          <ActivityIndicator size="large" color="#FFFFFF" />
                          <Text style={[styles.sosButtonSubtext, { marginTop: 10 }]}>Sending SOS Alert...</Text>
                        </>
                      ) : (
                        <>
                          <MaterialCommunityIcons name="alarm-light-outline" size={48} color="#FFFFFF" />
                          <Text style={styles.sosButtonText}>ACTIVATE SOS</Text>
                          <Text style={styles.sosButtonSubtext}>Tap to Trigger Emergency</Text>
                        </>
                      )}
                    </LinearGradient>
                  </TouchableOpacity>
                </View>

                <View style={styles.guidanceBox}>
                  <Text style={[typography.caption, { color: colors.textMuted, textAlign: 'center' }]}>
                    Accidental activation safeguard: A quick confirmation step will appear before alerting responders.
                  </Text>
                </View>
              </View>
            )}
          </View>
        )}
      </ScrollView>

      {/* Confirmation Modal to Prevent Accidental Activation */}
      <Modal
        visible={showConfirmModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowConfirmModal(false)}
      >
        <View style={styles.modalOverlay}>
          <View
            style={[
              styles.modalCard,
              { backgroundColor: colors.surfaceElevated || colors.surface, borderColor: colors.border, borderWidth: 1 }
            ]}
          >
            <ScrollView showsVerticalScrollIndicator={false} bounces={false}>
              <View style={[styles.modalIconWrap, { backgroundColor: colors.emergencyBg }]}>
                <Ionicons name="warning" size={28} color={colors.emergency} />
              </View>
              <Text style={[typography.h2, { color: colors.emergency, textAlign: 'center' }]}>
                Confirm Emergency SOS
              </Text>
              <Text style={[typography.bodySmall, { color: colors.textSecondary, textAlign: 'center', marginVertical: 8 }]}>
                Are you in immediate danger? This will broadcast an emergency alert to trusted contacts and nearby responders.
              </Text>

              {/* Emergency Type Selector */}
              <Text style={[typography.subtitle, { color: colors.textPrimary, marginTop: 8 }]}>
                Select Emergency Type:
              </Text>
              <View style={styles.typeGrid}>
                {EMERGENCY_TYPES.map((t) => (
                  <TouchableOpacity
                    key={t.id}
                    style={[
                      styles.typeBtn,
                      { borderColor: colors.border, backgroundColor: colors.surfaceSecondary },
                      selectedType === t.id && { borderColor: colors.emergency, backgroundColor: colors.emergencyBg }
                    ]}
                    onPress={() => setSelectedType(t.id)}
                    activeOpacity={0.8}
                  >
                    <Text style={{ fontSize: 18 }}>{t.icon}</Text>
                    <Text
                      style={[
                        styles.typeLabel,
                        { color: selectedType === t.id ? colors.emergency : colors.textPrimary },
                        selectedType === t.id && { fontWeight: '700' }
                      ]}
                    >
                      {t.label}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              {/* GPS Preference */}
              <TouchableOpacity
                style={styles.gpsRow}
                onPress={() => setIsPreciseLocation(!isPreciseLocation)}
                activeOpacity={0.8}
              >
                <Ionicons
                  name={isPreciseLocation ? 'checkbox' : 'square-outline'}
                  size={20}
                  color={isPreciseLocation ? colors.primary : colors.textMuted}
                />
                <Text style={[typography.caption, { color: colors.textPrimary, marginLeft: 8, flex: 1 }]}>
                  Share live GPS location if permitted (otherwise uses locality)
                </Text>
              </TouchableOpacity>

              {/* Modal Buttons */}
              <View style={styles.modalBtnRow}>
                <AppButton
                  title="Cancel"
                  variant="outline"
                  size="md"
                  onPress={() => setShowConfirmModal(false)}
                  style={{ flex: 1, marginRight: 8 }}
                />
                <AppButton
                  title="ACTIVATE NOW"
                  variant="danger"
                  size="md"
                  loading={triggering}
                  onPress={handleTriggerSos}
                  style={{ flex: 1.2 }}
                  icon={<Ionicons name="alert-circle" size={17} color="#FFFFFF" />}
                />
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
    </AppBackground>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1
  },
  tabBar: {
    flexDirection: 'row',
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0'
  },
  tabBtn: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 12
  },
  triggerArea: {
    alignItems: 'center',
    paddingVertical: 20
  },
  sosHaloOuter: {
    width: 230,
    height: 230,
    borderRadius: 115,
    borderWidth: 1.5,
    borderColor: 'rgba(255, 77, 109, 0.28)',
    backgroundColor: 'rgba(255, 77, 109, 0.08)',
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 14
  },
  bigSosButton: {
    width: 196,
    height: 196,
    borderRadius: 98,
    borderWidth: 4,
    borderColor: '#FFFFFF',
    justifyContent: 'center',
    alignItems: 'center',
    elevation: 10,
    shadowColor: '#C81938',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.45,
    shadowRadius: 14
  },
  sosButtonText: {
    color: '#FFFFFF',
    fontSize: 20,
    fontWeight: '900',
    letterSpacing: 1,
    marginTop: 6
  },
  sosButtonSubtext: {
    color: '#FEE2E2',
    fontSize: 11,
    fontWeight: '600'
  },
  guidanceBox: {
    paddingHorizontal: 20,
    marginTop: 16
  },
  activeSosCard: {
    padding: 16,
    borderWidth: 2,
    borderRadius: 12
  },
  activeHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12
  },
  defaultMsgBox: {
    padding: 12,
    borderRadius: 8,
    borderWidth: 1,
    marginBottom: 12
  },
  responderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 8,
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0'
  },
  chatBox: {
    padding: 10,
    borderRadius: 8,
    borderWidth: 1,
    marginBottom: 12
  },
  msgItem: {
    padding: 8,
    borderRadius: 8,
    marginBottom: 6,
    maxWidth: '85%'
  },
  inputRow: {
    flexDirection: 'row',
    marginTop: 8
  },
  chatInput: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    fontSize: 14
  },
  sendBtn: {
    marginLeft: 8,
    paddingHorizontal: 14,
    justifyContent: 'center',
    borderRadius: 8
  },
  actionBtnRow: {
    flexDirection: 'row',
    marginTop: 8
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.68)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 18
  },
  modalCard: {
    width: '100%',
    maxWidth: 400,
    maxHeight: '88%',
    padding: 20,
    borderRadius: 22,
    elevation: 10
  },
  modalIconWrap: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
    marginBottom: 10
  },
  typeGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginVertical: 8
  },
  typeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1.5,
    width: '48%'
  },
  typeLabel: {
    fontSize: 12.5,
    flexShrink: 1,
    marginLeft: 6
  },
  gpsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: 10
  },
  modalBtnRow: {
    flexDirection: 'row',
    marginTop: 14
  }
});

export default SOSScreen;
