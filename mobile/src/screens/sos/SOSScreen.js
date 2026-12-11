import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  StyleSheet,
  View,
  Text,
  ScrollView,
  FlatList,
  KeyboardAvoidingView,
  Platform,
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
import { chatSocket } from '../../services/chatSocket.js';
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
  const [nearbyActiveSos, setNearbyActiveSos] = useState([]);

  const isActiveStatus = (st) => Boolean(st && st !== 'CLOSED' && st !== 'CANCELLED');
  const isUserInvolvedInSos = (alertDoc, u) => {
    if (!alertDoc || !u?._id) return false;
    const myId = String(u._id);
    const senderId = String(alertDoc.sender?._id || alertDoc.sender || '');
    if (senderId === myId) return true;
    return Boolean(
      alertDoc.responders?.some((r) => String(r.user?._id || r.user || '') === myId)
    );
  };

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
      const u = userRef.current;
      const peerAlerts = activeList.filter(
        (a) => isActiveStatus(a.status) && !isUserInvolvedInSos(a, u)
      );
      setNearbyActiveSos(peerAlerts);

      const cur = currentAlertRef.current;
      if (cur?._id) {
        const matchInActive = activeList.find((a) => String(a._id) === String(cur._id));
        if (matchInActive && isActiveStatus(matchInActive.status)) {
          dispatch(setCurrentAlert(matchInActive));
        } else {
          try {
            const detail = await sosApi.getSosById(cur._id);
            const fresh = detail?.alert || detail;
            if (!fresh || !isActiveStatus(fresh.status)) {
              dispatch(clearCurrentAlert());
            } else {
              dispatch(setCurrentAlert(fresh));
            }
          } catch {
            dispatch(clearCurrentAlert());
          }
        }
      } else {
        const myAlert = activeList.find(
          (a) => isActiveStatus(a.status) && isUserInvolvedInSos(a, u)
        );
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

  const flatListRef = useRef(null);

  // Real-time SOS socket room + fallback polling while alert is active
  useEffect(() => {
    let msgInterval;
    let unsubMsg = () => {};
    let unsubAck = () => {};
    let unsubClosed = () => {};
    let unsubStatus = () => {};
    const alertId = currentAlert?._id;
    if (alertId) {
      loadConversation(alertId);
      chatSocket.connect().then(() => chatSocket.joinSosRoom(alertId)).catch(() => {});

      unsubMsg = chatSocket.on('sos_message', (payload) => {
        const msgAlertId = payload?.sosAlert?._id || payload?.sosAlert || payload?.alertId || alertId;
        if (String(msgAlertId) === String(alertId)) {
          dispatch(addConversationMessage(payload));
        }
      });

      unsubAck = chatSocket.on('sos_acknowledged', (payload) => {
        if (!payload?.alertId || String(payload.alertId) === String(alertId)) {
          loadConversation(alertId);
        }
      });

      unsubClosed = chatSocket.on('sos_closed', (payload) => {
        const closedId = payload?.sosId || payload?.alertId;
        if (!closedId || String(closedId) === String(alertId)) {
          dispatch(clearCurrentAlert());
        }
      });

      unsubStatus = chatSocket.on('sos_status_updated', (payload) => {
        const updId = payload?.sosId || payload?.alertId;
        if (
          (!updId || String(updId) === String(alertId)) &&
          ['CLOSED', 'CANCELLED'].includes(payload?.status)
        ) {
          dispatch(clearCurrentAlert());
        }
      });

      msgInterval = setInterval(() => loadConversation(alertId), 8000);
    }
    return () => {
      if (msgInterval) clearInterval(msgInterval);
      unsubMsg();
      unsubAck();
      unsubClosed();
      unsubStatus();
    };
  }, [currentAlert?._id, dispatch]);

  useEffect(() => {
    if (conversationMessages.length > 0) {
      setTimeout(() => flatListRef.current?.scrollToEnd({ animated: true }), 120);
    }
  }, [conversationMessages.length]);

  const loadConversation = async (alertId) => {
    try {
      const data = await sosApi.getSosConversation(alertId);
      if (data?.alert && !isActiveStatus(data.alert.status)) {
        dispatch(clearCurrentAlert());
        return;
      }
      if (data?.messages) {
        dispatch(setConversationMessages(data.messages));
      }
      if (data?.alert) {
        dispatch(setCurrentAlert(data.alert));
      }
    } catch (e) {
      if (e?.status === 403 || e?.status === 404) {
        dispatch(clearCurrentAlert());
      }
    }
  };

  useEffect(() => {
    const activeNow = Boolean(
      currentAlert && currentAlert.status !== 'CLOSED' && currentAlert.status !== 'CANCELLED'
    );
    if (route?.params?.openConfirm) {
      if (!activeNow) {
        if (currentAlert) dispatch(clearCurrentAlert());
        setActiveTab('SOS');
        setShowConfirmModal(true);
      }
      navigation.setParams({ openConfirm: false });
    }
  }, [route?.params?.openConfirm, currentAlert, dispatch, navigation]);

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
  const isAlertActive = Boolean(
    currentAlert && currentAlert.status !== 'CLOSED' && currentAlert.status !== 'CANCELLED'
  );

  const renderSosChatItem = ({ item: m }) => {
    const isSys = m.messageType === 'SYSTEM_UPDATE' || m.messageType === 'ALERT_BROADCAST';
    const senderId = m.sender?._id || m.sender;
    const isMine = Boolean(senderId && user?._id && String(senderId) === String(user._id));
    const senderRole = m.sender?.role || 'CITIZEN';
    const isPolice = senderRole === 'POLICE_ADMIN';
    const isMod = senderRole === 'MODERATOR';
    const timeStr = m.createdAt
      ? new Date(m.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      : '';

    if (isSys) {
      return (
        <View style={[styles.sysBanner, { backgroundColor: colors.emergencyBg, borderColor: colors.emergency + '44' }]}>
          <Ionicons name="shield-checkmark" size={14} color={colors.emergency} style={{ marginRight: 6 }} />
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 12, fontWeight: '700', color: colors.emergency }}>
              {m.messageType === 'ALERT_BROADCAST' ? 'OFFICIAL SOS BROADCAST' : 'DISPATCH UPDATE'}
            </Text>
            <Text style={{ fontSize: 13, color: colors.textPrimary, marginTop: 2, lineHeight: 18 }}>
              {m.text}
            </Text>
          </View>
        </View>
      );
    }

    return (
      <View
        style={[
          styles.bubbleWrapper,
          { alignSelf: isMine ? 'flex-end' : 'flex-start' }
        ]}
      >
        {!isMine && (
          <View style={styles.senderMetaRow}>
            <Text style={{ fontSize: 11, fontWeight: '700', color: isPolice ? colors.emergency : colors.textSecondary }}>
              {m.sender?.fullName || (isPolice ? 'Police Dispatch' : 'Responder')}
            </Text>
            {isPolice && (
              <View style={[styles.roleTag, { backgroundColor: colors.emergency }]}>
                <Text style={styles.roleTagText}>POLICE</Text>
              </View>
            )}
            {isMod && (
              <View style={[styles.roleTag, { backgroundColor: colors.primary }]}>
                <Text style={styles.roleTagText}>MOD</Text>
              </View>
            )}
          </View>
        )}

        <View
          style={[
            styles.chatBubble,
            isMine
              ? {
                  backgroundColor: colors.emergency,
                  borderBottomRightRadius: 4
                }
              : {
                  backgroundColor: colors.surface,
                  borderColor: isPolice ? colors.emergency + '66' : colors.border,
                  borderWidth: 1,
                  borderBottomLeftRadius: 4
                }
          ]}
        >
          <Text
            style={{
              fontSize: 15,
              lineHeight: 20,
              color: isMine ? '#FFFFFF' : colors.textPrimary
            }}
          >
            {m.text}
          </Text>
          {Boolean(timeStr) && (
            <Text
              style={{
                fontSize: 10,
                marginTop: 4,
                alignSelf: 'flex-end',
                color: isMine ? 'rgba(255,255,255,0.78)' : colors.textMuted
              }}
            >
              {timeStr}
            </Text>
          )}
        </View>
      </View>
    );
  };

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

      {activeTab === 'SOS' && isAlertActive ? (
        /* ================= EDGE-TO-EDGE ACTIVE SOS LIVE DISPATCH CHAT ================= */
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          keyboardVerticalOffset={Platform.OS === 'ios' ? 90 : 0}
        >
          {/* Compact Emergency Status Bar */}
          <View style={[styles.sosStatusStrip, { backgroundColor: colors.emergencyBg, borderBottomColor: colors.emergency + '44' }]}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', flex: 1 }}>
                <View style={[styles.liveDot, { backgroundColor: colors.emergency }]} />
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 14, fontWeight: '800', color: colors.emergency }} numberOfLines={1}>
                    SOS {currentAlert.status.replace(/_/g, ' ')} • {currentAlert.emergencyType}
                  </Text>
                  <Text style={{ fontSize: 11, color: colors.textSecondary, marginTop: 1 }} numberOfLines={1}>
                    👥 {currentAlert.responders?.length || 0} active responders • 📍 {currentAlert.approximateLocation?.address || 'Locality vicinity'}
                  </Text>
                </View>
              </View>

              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                {currentAlert.mapPreviewUrl && (
                  <TouchableOpacity
                    style={[styles.headerPillBtn, { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1 }]}
                    onPress={() => Linking.openURL(currentAlert.mapPreviewUrl)}
                  >
                    <Ionicons name="navigate-outline" size={14} color={colors.primary} />
                  </TouchableOpacity>
                )}

                {!isSender && !isResponder && (
                  <TouchableOpacity
                    style={[styles.headerPillBtn, { backgroundColor: colors.primary }]}
                    onPress={handleRespond}
                    disabled={responding}
                  >
                    <Text style={{ color: '#FFFFFF', fontSize: 11, fontWeight: '700' }}>
                      {responding ? '...' : '🙋 Respond'}
                    </Text>
                  </TouchableOpacity>
                )}

                {isSender && (
                  <>
                    <TouchableOpacity
                      style={[styles.headerPillBtn, { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1 }]}
                      onPress={handleCancelSos}
                    >
                      <Text style={{ color: colors.textSecondary, fontSize: 11, fontWeight: '700' }}>Cancel</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.headerPillBtn, { backgroundColor: '#16A34A' }]}
                      onPress={handleCloseSos}
                    >
                      <Text style={{ color: '#FFFFFF', fontSize: 11, fontWeight: '800' }}>✓ Resolve</Text>
                    </TouchableOpacity>
                  </>
                )}
              </View>
            </View>
          </View>

          {/* Full-Height Live Emergency Thread */}
          <FlatList
            ref={flatListRef}
            data={conversationMessages}
            keyExtractor={(item, idx) => String(item?._id || idx)}
            renderItem={renderSosChatItem}
            style={{ flex: 1 }}
            contentContainerStyle={styles.chatListContent}
            keyboardShouldPersistTaps="handled"
            ListEmptyComponent={
              <View style={{ alignItems: 'center', paddingVertical: 40, paddingHorizontal: 24 }}>
                <Ionicons name="chatbubbles-outline" size={38} color={colors.textMuted} />
                <Text style={[typography.subtitle, { color: colors.textPrimary, marginTop: 10 }]}>
                  Emergency Dispatch Channel Ready
                </Text>
                <Text style={[typography.caption, { color: colors.textMuted, textAlign: 'center', marginTop: 4 }]}>
                  Messages sent here go immediately to Police dispatchers and verified responders.
                </Text>
              </View>
            }
          />

          {/* Docked Sleek Composer */}
          <View style={[styles.composerBar, { backgroundColor: colors.surface, borderTopColor: colors.border }]}>
            <TextInput
              style={[
                styles.pillInput,
                {
                  backgroundColor: colors.surfaceSecondary,
                  borderColor: colors.border,
                  color: colors.textPrimary
                }
              ]}
              placeholder="Message police & responders..."
              placeholderTextColor={colors.textMuted}
              value={inputText}
              onChangeText={setInputText}
              multiline
              maxLength={800}
            />
            <TouchableOpacity
              style={[
                styles.circleSendBtn,
                { backgroundColor: inputText.trim() ? colors.emergency : colors.border }
              ]}
              onPress={handleSendMessage}
              disabled={sendingMsg || !inputText.trim()}
            >
              {sendingMsg ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Ionicons name="send" size={18} color="#FFFFFF" />
              )}
            </TouchableOpacity>
          </View>
        </KeyboardAvoidingView>
      ) : (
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
            {nearbyActiveSos.length > 0 && (
              <AppCard style={{ marginBottom: 14, borderColor: colors.emergency + '55', borderWidth: 1 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                  <View style={{ flex: 1 }}>
                    <Text style={[typography.subtitle, { color: colors.emergency }]}>
                      🚨 Neighbor SOS Active Nearby
                    </Text>
                    <Text style={[typography.caption, { color: colors.textSecondary, marginTop: 2 }]} numberOfLines={2}>
                      {nearbyActiveSos[0]?.sender?.fullName || nearbyActiveSos[0]?.senderName || 'Community Member'} •{' '}
                      {(nearbyActiveSos[0]?.emergencyType || 'EMERGENCY').replace(/_/g, ' ')}
                    </Text>
                  </View>
                  <TouchableOpacity
                    onPress={() => dispatch(setCurrentAlert(nearbyActiveSos[0]))}
                    style={[styles.headerPillBtn, { backgroundColor: colors.primary }]}
                  >
                    <Text style={{ color: '#FFFFFF', fontSize: 11, fontWeight: '700' }}>Open / Assist</Text>
                  </TouchableOpacity>
                </View>
              </AppCard>
            )}
            {/* Idle / Ready SOS Trigger Button */}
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
                      colors={colors.gradientDanger || ['#CA2851', '#FF6766']}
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
          </View>
        )}
      </ScrollView>
      )}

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
    shadowColor: '#CA2851',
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
  sosStatusStrip: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: 1
  },
  liveDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    marginRight: 10
  },
  headerPillBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center'
  },
  chatListContent: {
    paddingHorizontal: 14,
    paddingVertical: 14,
    flexGrow: 1
  },
  sysBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 12
  },
  bubbleWrapper: {
    maxWidth: '82%',
    marginBottom: 10
  },
  senderMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 3,
    marginLeft: 4
  },
  roleTag: {
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 6
  },
  roleTagText: {
    color: '#FFFFFF',
    fontSize: 9,
    fontWeight: '800'
  },
  chatBubble: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 18
  },
  composerBar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderTopWidth: 1,
    gap: 8
  },
  pillInput: {
    flex: 1,
    minHeight: 42,
    maxHeight: 96,
    borderWidth: 1,
    borderRadius: 21,
    paddingHorizontal: 16,
    paddingVertical: 10,
    fontSize: 15
  },
  circleSendBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center'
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
