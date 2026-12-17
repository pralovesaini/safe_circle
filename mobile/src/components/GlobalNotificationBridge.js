import React, { useEffect, useRef } from 'react';
import { StyleSheet, View, Text, TouchableOpacity, Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import * as Notifications from 'expo-notifications';
import { useDispatch, useSelector } from 'react-redux';
import { useTheme } from '../theme/ThemeContext.js';
import chatSocket from '../services/chatSocket.js';
import notificationService from '../services/notificationService.js';
import {
  fetchNotifications,
  fetchNotices,
  receiveRealtimeNotification,
  dismissLiveBanner,
  markNotificationReadThunk
} from '../redux/slices/notificationsSlice.js';
import {
  fetchDirectConversations,
  directMessageReceived
} from '../redux/slices/chatSlice.js';
import { upsertReport } from '../redux/slices/reportsSlice.js';
import { setVerificationFromKyc, refreshUserProfile } from '../redux/slices/authSlice.js';

export const GlobalNotificationBridge = () => {
  const { colors } = useTheme();
  const dispatch = useDispatch();
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();

  const user = useSelector((state) => state.auth.user);
  const localityId = useSelector(
    (state) => state.locality.selectedLocality?._id || state.locality.currentLocality?._id || state.auth.user?.locality?._id || state.auth.user?.locality
  );
  const liveBanner = useSelector((state) => state.notifications.liveBanner);
  const activeDirectChatPeerId = useSelector((state) => state.chat.activeDirectChatPeerId);
  const activePeerRef = useRef(activeDirectChatPeerId);
  useEffect(() => {
    activePeerRef.current = activeDirectChatPeerId;
  }, [activeDirectChatPeerId]);

  const navigateFromPayload = (notif) => {
    const type = notif?.type;
    const data = notif?.data || {};
    if (notif?.id || notif?._id) {
      dispatch(markNotificationReadThunk(notif.id || notif._id));
    }

    if (type === 'SOS') {
      navigation.navigate('SOSTab', { alertId: data.alertId || data._id });
    } else if (type === 'REPORT_UPDATE' && data.reportId) {
      navigation.navigate('ReportsTab', {
        screen: 'ReportDetails',
        initial: false,
        params: { report: { _id: data.reportId } }
      });
    } else if (type === 'MESSAGE' && data.senderId) {
      navigation.navigate('CommunityTab', {
        screen: 'DirectChat',
        initial: false,
        params: {
          recipientId: data.senderId,
          recipientName: data.senderName || 'Neighbor',
          recipientRole: data.senderRole || 'CITIZEN',
          recipientVerification: data.senderVerification || 'UNVERIFIED'
        }
      });
    } else if (type === 'BULLETIN') {
      navigation.navigate('CommunityTab', { screen: 'NoticeBoard', initial: false });
    } else {
      navigation.navigate('HomeTab', { screen: 'Notifications', initial: false });
    }
  };

  useEffect(() => {
    if (!user?._id) return;

    notificationService.requestPermissionIfNeeded();
    dispatch(fetchNotifications({ locality: localityId }));
    dispatch(fetchDirectConversations());

    chatSocket.connect();

    const unsubNotif = chatSocket.on('new_notification', (payload) => {
      if (payload?.actor && String(payload.actor) === String(user._id)) return;
      // Suppress notification banner/tray when both users are actively inside this 1-to-1 chat
      if (
        payload?.type === 'MESSAGE' &&
        !payload?.data?.isChatRequest &&
        activePeerRef.current &&
        String(payload?.data?.senderId) === String(activePeerRef.current)
      ) {
        return;
      }
      dispatch(receiveRealtimeNotification(payload));
      notificationService.showLocalNotification({
        title: payload.title,
        body: payload.body,
        type: payload.type,
        data: payload.data
      });
      if (payload.type === 'BULLETIN' && localityId) {
        dispatch(fetchNotices({ locality: localityId }));
      }
      if (payload.type === 'MESSAGE') {
        dispatch(fetchDirectConversations());
      }
      if (payload.type === 'SYSTEM' && payload.data?.verificationStatus) {
        dispatch(setVerificationFromKyc(payload.data));
      }
    });

    const unsubReqRx = chatSocket.on('chat_request_received', () => {
      dispatch(fetchDirectConversations());
    });
    const unsubReqUpd = chatSocket.on('chat_request_updated', () => {
      dispatch(fetchDirectConversations());
    });

    const unsubDirectMsg = chatSocket.on('receive_direct_message', (msg) => {
      dispatch(directMessageReceived({ message: msg, currentUserId: user._id }));
      dispatch(fetchDirectConversations());
    });

    const unsubDirectSent = chatSocket.on('direct_message_sent', () => {
      dispatch(fetchDirectConversations());
    });

    const unsubDirectRead = chatSocket.on('direct_messages_read', () => {
      dispatch(fetchDirectConversations());
    });

    const unsubReport = chatSocket.on('report_status_updated', (payload) => {
      if (payload?.report) {
        dispatch(upsertReport(payload.report));
      }
    });

    const unsubKyc = chatSocket.on('verification_status_updated', (payload) => {
      if (payload && String(payload.userId) === String(user._id)) {
        dispatch(setVerificationFromKyc(payload));
      }
    });

    // Periodic silent sync every 30s in case socket reconnected while idle
    const poll = setInterval(() => {
      dispatch(fetchNotifications({ locality: localityId }));
      dispatch(fetchDirectConversations());
      if (user?.verificationStatus !== 'VERIFIED') {
        dispatch(refreshUserProfile());
      }
    }, 30000);

    let responseSub = null;
    if (Platform.OS !== 'web') {
      responseSub = Notifications.addNotificationResponseReceivedListener((response) => {
        const data = response?.notification?.request?.content?.data || {};
        navigateFromPayload({ type: data.type, data });
      });
    }

    return () => {
      unsubNotif();
      unsubDirectMsg();
      unsubDirectSent();
      unsubDirectRead();
      unsubReqRx();
      unsubReqUpd();
      unsubReport();
      unsubKyc();
      clearInterval(poll);
      if (responseSub) responseSub.remove();
    };
  }, [user?._id, localityId, dispatch]);

  useEffect(() => {
    if (!liveBanner) return;
    const t = setTimeout(() => {
      dispatch(dismissLiveBanner());
    }, 5500);
    return () => clearTimeout(t);
  }, [liveBanner, dispatch]);

  if (!liveBanner) return null;

  const isSos = liveBanner.type === 'SOS';
  const accentColor = isSos ? colors.emergency : colors.primary;

  return (
    <View style={[styles.bannerContainer, { top: Math.max(insets.top, 8) + 6 }]} pointerEvents="box-none">
      <TouchableOpacity
        activeOpacity={0.92}
        onPress={() => {
          const item = liveBanner;
          dispatch(dismissLiveBanner());
          navigateFromPayload(item);
        }}
        style={[
          styles.bannerCard,
          {
            backgroundColor: colors.surfaceElevated || colors.surface,
            borderColor: accentColor
          }
        ]}
      >
        <View style={[styles.iconCircle, { backgroundColor: accentColor + '22' }]}>
          <Ionicons
            name={isSos ? 'warning' : 'notifications'}
            size={18}
            color={accentColor}
          />
        </View>
        <View style={styles.textWrap}>
          <Text style={[styles.title, { color: colors.textPrimary }]} numberOfLines={1}>
            {liveBanner.title}
          </Text>
          <Text style={[styles.body, { color: colors.textSecondary }]} numberOfLines={2}>
            {liveBanner.body}
          </Text>
        </View>
        <TouchableOpacity
          onPress={() => dispatch(dismissLiveBanner())}
          style={styles.closeBtn}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <Ionicons name="close" size={16} color={colors.textMuted} />
        </TouchableOpacity>
      </TouchableOpacity>
    </View>
  );
};

const styles = StyleSheet.create({
  bannerContainer: {
    position: 'absolute',
    left: 14,
    right: 14,
    zIndex: 999
  },
  bannerCard: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 11,
    borderRadius: 16,
    borderWidth: 1.5,
    elevation: 10,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.35,
    shadowRadius: 10
  },
  iconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10
  },
  textWrap: {
    flex: 1
  },
  title: {
    fontSize: 13,
    fontWeight: '800'
  },
  body: {
    fontSize: 12,
    marginTop: 2
  },
  closeBtn: {
    marginLeft: 8,
    padding: 4
  }
});

export default GlobalNotificationBridge;
