import React, { useState, useEffect, useCallback } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  StyleSheet,
  View,
  Text,
  FlatList,
  TouchableOpacity,
  RefreshControl
} from 'react-native';
import { useSelector, useDispatch } from 'react-redux';
import { useTheme } from '../../theme/ThemeContext.js';
import { AppBackground } from '../../components/AppBackground.js';
import { AppCard } from '../../components/AppCard.js';
import { LoadingIndicator } from '../../components/LoadingIndicator.js';
import { EmptyState } from '../../components/EmptyState.js';
import { noticeApi } from '../../services/noticeApi.js';
import { sosApi } from '../../services/sosApi.js';
import chatSocket from '../../services/chatSocket.js';
import { formatDate } from '../../utils/formatters.js';

export const NotificationsScreen = ({ navigation }) => {
  const { colors, typography, spacing } = useTheme();
  const currentUser = useSelector((state) => state.auth.user);

  const [notifications, setNotifications] = useState([]);
  const [filter, setFilter] = useState('ALL'); // ALL, SOS, MESSAGES, BULLETINS
  const [refreshing, setRefreshing] = useState(false);

  const loadLiveNotifications = useCallback(async () => {
    try {
      const items = [];
      const localityId = currentUser?.locality?._id || currentUser?.locality;

      const [activeSos, noticesRes] = await Promise.all([
        sosApi.getActiveSosAlerts().catch(() => []),
        localityId ? noticeApi.getNotices(localityId).catch(() => null) : Promise.resolve(null)
      ]);

      if (Array.isArray(activeSos)) {
        activeSos.forEach((alert) => {
          items.push({
            id: `sos_${alert._id || alert.id}`,
            type: 'SOS',
            title: `🚨 EMERGENCY SOS: ${alert.emergencyType || 'Assistance Needed'}`,
            body:
              alert.defaultMessage ||
              `Emergency reported near ${alert.approximateLocation?.address || 'your locality'}.`,
            createdAt: alert.createdAt || new Date(),
            data: alert,
            isRead: false
          });
        });
      }

      const notices = noticesRes?.data?.notices || noticesRes?.notices || [];
      if (Array.isArray(notices)) {
        notices.forEach((n) => {
          items.push({
            id: `notice_${n._id}`,
            type: 'BULLETIN',
            title: `📢 ${n.title || 'Safety Bulletin'}`,
            body: n.content || '',
            createdAt: n.createdAt || new Date(),
            data: n,
            isRead: true
          });
        });
      }

      items.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
      setNotifications(items);
    } catch (e) {
      // Non-blocking
    } finally {
      setRefreshing(false);
    }
  }, [currentUser]);

  // Load real backend notices/SOS alerts + attach socket listeners
  useEffect(() => {
    loadLiveNotifications();
    const unsubSos = chatSocket.on('sos_emergency_broadcast', (alert) => {
      const newNotif = {
        id: `sos_${alert._id || Date.now()}`,
        type: 'SOS',
        title: `🚨 EMERGENCY SOS: ${alert.emergencyType || 'Assistance Needed'}`,
        body: `Emergency reported at ${alert.approximateLocation?.address || 'nearby location'}. Please stand by to respond.`,
        createdAt: new Date(),
        data: alert,
        isRead: false
      };
      setNotifications((prev) => [newNotif, ...prev]);
    });

    const unsubDirectMsg = chatSocket.on('receive_direct_message', (msg) => {
      const newNotif = {
        id: `msg_${msg._id || Date.now()}`,
        type: 'MESSAGE',
        title: `💬 New Message from ${msg.sender?.fullName || 'Neighbor'}`,
        body: msg.text,
        createdAt: new Date(),
        data: msg,
        isRead: false
      };
      setNotifications((prev) => [newNotif, ...prev]);
    });

    const unsubAnnouncement = chatSocket.on('group_announcement', (ann) => {
      const newNotif = {
        id: `ann_${ann._id || Date.now()}`,
        type: 'BULLETIN',
        title: '📢 Safety Bulletin Announcement',
        body: ann.text,
        createdAt: new Date(),
        data: ann,
        isRead: false
      };
      setNotifications((prev) => [newNotif, ...prev]);
    });

    return () => {
      unsubSos();
      unsubDirectMsg();
      unsubAnnouncement();
    };
  }, [loadLiveNotifications]);

  const onRefresh = () => {
    setRefreshing(true);
    loadLiveNotifications();
  };

  const markAllAsRead = () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
  };

  const handleNotificationPress = (notif) => {
    // Mark as read
    setNotifications((prev) =>
      prev.map((n) => (n.id === notif.id ? { ...n, isRead: true } : n))
    );

    switch (notif.type) {
      case 'SOS':
        navigation.navigate('SOSTab', { alertId: notif.data?._id || notif.data?.id });
        break;
      case 'MESSAGE':
        if (notif.data?.sender?._id) {
          navigation.navigate('DirectChat', {
            recipientId: notif.data.sender._id,
            recipientName: notif.data.sender.fullName,
            recipientRole: notif.data.sender.role,
            recipientVerification: notif.data.sender.verificationStatus
          });
        }
        break;
      case 'BULLETIN':
        navigation.navigate('NoticeBoard');
        break;
      default:
        break;
    }
  };

  const filteredNotifs = notifications.filter((n) => {
    if (filter === 'ALL') return true;
    if (filter === 'SOS') return n.type === 'SOS';
    if (filter === 'MESSAGES') return n.type === 'MESSAGE';
    if (filter === 'BULLETINS') return n.type === 'BULLETIN';
    return true;
  });

  const getNotifStyle = (type) => {
    switch (type) {
      case 'SOS':
        return { bg: '#FEF2F2', border: '#DC2626', icon: '🚨', titleColor: '#DC2626' };
      case 'MESSAGE':
        return { bg: '#EFF6FF', border: '#3B82F6', icon: '💬', titleColor: '#1E40AF' };
      case 'BULLETIN':
        return { bg: '#FFFBEB', border: '#F59E0B', icon: '📢', titleColor: '#B45309' };
      default:
        return { bg: '#F8FAFC', border: '#CBD5E1', icon: '🔔', titleColor: '#334155' };
    }
  };

  const renderItem = ({ item }) => {
    const styleInfo = getNotifStyle(item.type);

    return (
      <TouchableOpacity activeOpacity={0.8} onPress={() => handleNotificationPress(item)}>
        <AppCard
          style={[
            styles.notifCard,
            {
              backgroundColor: item.isRead ? colors.surface : styleInfo.bg,
              borderColor: item.isRead ? colors.border : styleInfo.border
            }
          ]}
        >
          <View style={styles.notifRow}>
            <View style={styles.iconBox}>
              <Text style={{ fontSize: 22 }}>{styleInfo.icon}</Text>
            </View>

            <View style={{ flex: 1, marginLeft: 10 }}>
              <View style={styles.cardHeader}>
                <Text
                  style={[
                    typography.subtitle,
                    {
                      color: item.isRead ? colors.textPrimary : styleInfo.titleColor,
                      fontWeight: item.isRead ? '600' : '800'
                    }
                  ]}
                  numberOfLines={1}
                >
                  {item.title}
                </Text>
                {!item.isRead && <View style={styles.unreadDot} />}
              </View>

              <Text
                style={[
                  typography.caption,
                  { color: colors.textSecondary, marginTop: 4, lineHeight: 18 }
                ]}
              >
                {item.body}
              </Text>

              <Text style={[typography.caption, { color: colors.textMuted, fontSize: 10, marginTop: 6 }]}>
                {formatDate(item.createdAt)}
              </Text>
            </View>
          </View>
        </AppCard>
      </TouchableOpacity>
    );
  };

  return (
    <AppBackground>
      <SafeAreaView style={styles.container} edges={['bottom']}>
      {/* Header and Filter Row */}
      <View style={[styles.headerBox, { backgroundColor: colors.surface, borderBottomColor: colors.border }]}>
        <View style={styles.titleRow}>
          <Text style={[typography.h2, { color: colors.textPrimary }]}>Notifications</Text>
          <TouchableOpacity onPress={markAllAsRead}>
            <Text style={{ color: colors.primary, fontSize: 13, fontWeight: '700' }}>
              Mark All Read
            </Text>
          </TouchableOpacity>
        </View>

        <View style={styles.filterRow}>
          {[
            { key: 'ALL', label: 'All' },
            { key: 'SOS', label: '🚨 SOS' },
            { key: 'MESSAGES', label: '💬 Messages' },
            { key: 'BULLETINS', label: '📢 Bulletins' }
          ].map((tab) => (
            <TouchableOpacity
              key={tab.key}
              style={[
                styles.filterPill,
                filter === tab.key && { backgroundColor: colors.primary }
              ]}
              onPress={() => setFilter(tab.key)}
            >
              <Text style={[styles.filterText, filter === tab.key && { color: '#FFFFFF' }]}>
                {tab.label}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>

      <FlatList
        data={filteredNotifs}
        keyExtractor={(item) => item.id}
        renderItem={renderItem}
        contentContainerStyle={styles.listContent}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        ListEmptyComponent={
          <EmptyState
            title="No Notifications"
            description="You are all caught up with your emergency alerts and community notifications."
          />
        }
      />
    </SafeAreaView>
    </AppBackground>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  headerBox: { padding: 14, borderBottomWidth: 1 },
  titleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12
  },
  filterRow: { flexDirection: 'row', gap: 6 },
  filterPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 14,
    backgroundColor: '#E2E8F0'
  },
  filterText: { fontSize: 11, fontWeight: '700', color: '#475569' },
  listContent: { padding: 12 },
  notifCard: {
    padding: 12,
    borderRadius: 10,
    borderWidth: 1.5,
    marginBottom: 10
  },
  notifRow: { flexDirection: 'row', alignItems: 'flex-start' },
  iconBox: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center'
  },
  unreadDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#EF4444',
    marginLeft: 6
  }
});

export default NotificationsScreen;
