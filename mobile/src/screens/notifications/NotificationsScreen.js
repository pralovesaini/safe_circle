import React, { useState, useEffect, useCallback } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  StyleSheet,
  View,
  Text,
  FlatList,
  ScrollView,
  TouchableOpacity,
  RefreshControl
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSelector, useDispatch } from 'react-redux';
import { useTheme } from '../../theme/ThemeContext.js';
import { AppBackground } from '../../components/AppBackground.js';
import { AppCard } from '../../components/AppCard.js';
import { EmptyState } from '../../components/EmptyState.js';
import { formatDate } from '../../utils/formatters.js';
import {
  fetchNotifications,
  markNotificationReadThunk,
  markAllNotificationsReadThunk
} from '../../redux/slices/notificationsSlice.js';

const FILTER_OPTIONS = [
  { id: 'ALL', label: 'All' },
  { id: 'SOS', label: 'SOS' },
  { id: 'REPORT_UPDATE', label: 'Reports' },
  { id: 'BULLETIN', label: 'Bulletins' },
  { id: 'MESSAGE', label: 'Messages' }
];

export const NotificationsScreen = ({ navigation }) => {
  const { colors, typography, spacing } = useTheme();
  const dispatch = useDispatch();

  const { items, unreadCount, isLoading } = useSelector((state) => state.notifications);
  const localityId = useSelector(
    (state) =>
      state.locality.selectedLocality?._id ||
      state.locality.currentLocality?._id ||
      state.auth.user?.locality?._id ||
      state.auth.user?.locality
  );

  const [filter, setFilter] = useState('ALL');
  const [refreshing, setRefreshing] = useState(false);

  const loadAll = useCallback(async () => {
    try {
      await dispatch(fetchNotifications({ locality: localityId })).unwrap();
    } catch (e) {
      // Non-blocking fallback
    } finally {
      setRefreshing(false);
    }
  }, [dispatch, localityId]);

  useEffect(() => {
    loadAll();
    const unsub = navigation?.addListener?.('focus', loadAll);
    return unsub;
  }, [loadAll, navigation]);

  const handleMarkAllRead = () => {
    dispatch(markAllNotificationsReadThunk());
  };

  const handleNotificationPress = (notif) => {
    if (!notif.isRead) {
      dispatch(markNotificationReadThunk(notif.id || notif._id));
    }

    const d = notif.data || {};
    switch (notif.type) {
      case 'SOS':
        navigation.navigate('SOSTab', { alertId: d.alertId || d._id });
        break;
      case 'REPORT_UPDATE':
        if (d.reportId) {
          navigation.navigate('ReportsTab', {
            screen: 'ReportDetails',
            initial: false,
            params: { report: { _id: d.reportId } }
          });
        } else {
          navigation.navigate('ReportsTab');
        }
        break;
      case 'MESSAGE':
        if (d.senderId) {
          navigation.navigate('CommunityTab', {
            screen: 'DirectChat',
            initial: false,
            params: {
              recipientId: d.senderId,
              recipientName: d.senderName || 'Neighbor',
              recipientRole: d.senderRole || 'CITIZEN',
              recipientVerification: d.senderVerification || 'UNVERIFIED'
            }
          });
        } else {
          navigation.navigate('CommunityTab');
        }
        break;
      case 'BULLETIN':
        navigation.navigate('CommunityTab', { screen: 'NoticeBoard', initial: false });
        break;
      default:
        break;
    }
  };

  const filteredNotifs = items.filter((n) => (filter === 'ALL' ? true : n.type === filter));

  const getNotifTheme = (type) => {
    switch (type) {
      case 'SOS':
        return { bg: colors.emergencyBg, border: colors.emergency, icon: 'warning', color: colors.emergency };
      case 'REPORT_UPDATE':
        return { bg: colors.successBg, border: colors.success, icon: 'shield-checkmark', color: colors.success };
      case 'MESSAGE':
        return { bg: colors.infoBg, border: colors.info, icon: 'chatbubble-ellipses', color: colors.info };
      case 'BULLETIN':
        return { bg: colors.warningBg, border: colors.warning, icon: 'megaphone', color: colors.warning };
      default:
        return { bg: colors.primaryLight, border: colors.primary, icon: 'notifications', color: colors.primary };
    }
  };

  const renderItem = ({ item }) => {
    const themeInfo = getNotifTheme(item.type);

    return (
      <TouchableOpacity activeOpacity={0.8} onPress={() => handleNotificationPress(item)}>
        <AppCard
          style={[
            styles.notifCard,
            {
              backgroundColor: item.isRead ? colors.surface : colors.surfaceElevated || colors.surface,
              borderColor: item.isRead ? colors.border : themeInfo.border + '99'
            }
          ]}
        >
          <View style={styles.notifRow}>
            <View style={[styles.iconBox, { backgroundColor: themeInfo.bg }]}>
              <Ionicons name={themeInfo.icon} size={20} color={themeInfo.color} />
            </View>

            <View style={{ flex: 1, marginLeft: 12 }}>
              <View style={styles.cardHeader}>
                <Text
                  style={[
                    typography.subtitle,
                    {
                      color: item.isRead ? colors.textPrimary : themeInfo.color,
                      fontWeight: item.isRead ? '600' : '800',
                      flex: 1,
                      marginRight: 8
                    }
                  ]}
                  numberOfLines={1}
                >
                  {item.title}
                </Text>
                {!item.isRead && <View style={[styles.unreadDot, { backgroundColor: themeInfo.color }]} />}
              </View>

              <Text style={[typography.bodySmall, { color: colors.textSecondary, marginTop: 3, lineHeight: 18 }]} numberOfLines={2}>
                {item.body}
              </Text>

              <Text style={[typography.caption, { color: colors.textMuted, marginTop: 6, fontSize: 11 }]}>
                {formatDate(item.createdAt)}
              </Text>
            </View>

            <Ionicons name="chevron-forward" size={16} color={colors.textMuted} style={{ marginLeft: 6 }} />
          </View>
        </AppCard>
      </TouchableOpacity>
    );
  };

  return (
    <AppBackground>
      <SafeAreaView style={styles.container} edges={['bottom']}>
        <View style={[styles.headerRow, { backgroundColor: colors.surface, borderBottomColor: colors.border }]}>
          <View>
            <Text style={[typography.h3, { color: colors.textPrimary }]}>Notifications</Text>
            <Text style={[typography.caption, { color: colors.textSecondary }]}>
              {unreadCount > 0 ? `${unreadCount} unread alert${unreadCount === 1 ? '' : 's'}` : 'All caught up'}
            </Text>
          </View>
          {unreadCount > 0 && (
            <TouchableOpacity onPress={handleMarkAllRead} style={[styles.markBtn, { backgroundColor: colors.primaryLight }]}>
              <Ionicons name="checkmark-done" size={14} color={colors.primary} style={{ marginRight: 5 }} />
              <Text style={[styles.markBtnText, { color: colors.primary }]}>Mark all read</Text>
            </TouchableOpacity>
          )}
        </View>

        <View style={[styles.filterBarWrapper, { backgroundColor: colors.surface, borderBottomColor: colors.border }]}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterBar}>
            {FILTER_OPTIONS.map((f) => {
              const active = filter === f.id;
              return (
                <TouchableOpacity
                  key={f.id}
                  style={[
                    styles.filterPill,
                    {
                      backgroundColor: active ? colors.primary : colors.surfaceSecondary,
                      borderColor: active ? colors.primary : colors.border
                    }
                  ]}
                  onPress={() => setFilter(f.id)}
                >
                  <Text style={[styles.filterText, { color: active ? '#FFFFFF' : colors.textSecondary }]}>
                    {f.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>

        <FlatList
          data={filteredNotifs}
          keyExtractor={(item) => String(item.id || item._id)}
          renderItem={renderItem}
          contentContainerStyle={{ padding: spacing.base, paddingBottom: 28, flexGrow: 1 }}
          refreshControl={<RefreshControl refreshing={refreshing || isLoading} onRefresh={() => { setRefreshing(true); loadAll(); }} />}
          ListEmptyComponent={
            <EmptyState
              icon="🔔"
              title="No Notifications Yet"
              description="Live SOS alerts, Police/Moderator report updates, safety bulletins, and direct messages appear here automatically."
            />
          }
        />
      </SafeAreaView>
    </AppBackground>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1
  },
  markBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10
  },
  markBtnText: {
    fontSize: 12,
    fontWeight: '700'
  },
  filterBarWrapper: {
    borderBottomWidth: 1,
    paddingVertical: 10
  },
  filterBar: {
    paddingHorizontal: 14,
    gap: 8
  },
  filterPill: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 16,
    borderWidth: 1
  },
  filterText: { fontSize: 12, fontWeight: '700' },
  notifCard: {
    marginBottom: 10
  },
  notifRow: { flexDirection: 'row', alignItems: 'center' },
  iconBox: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center'
  },
  cardHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  unreadDot: {
    width: 8,
    height: 8,
    borderRadius: 4
  }
});

export default NotificationsScreen;
