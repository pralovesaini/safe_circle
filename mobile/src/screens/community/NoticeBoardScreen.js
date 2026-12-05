import React, { useEffect } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  StyleSheet,
  View,
  Text,
  FlatList,
  RefreshControl
} from 'react-native';
import { useDispatch, useSelector } from 'react-redux';
import { useTheme } from '../../theme/ThemeContext.js';
import { AppBackground } from '../../components/AppBackground.js';
import { AppCard } from '../../components/AppCard.js';
import { EmptyState } from '../../components/EmptyState.js';
import { LoadingIndicator } from '../../components/LoadingIndicator.js';
import { Emergency112Bar } from '../../components/Emergency112Bar.js';
import { formatDate } from '../../utils/formatters.js';
import { fetchNotices } from '../../redux/slices/notificationsSlice.js';

export const NoticeBoardScreen = () => {
  const { colors, typography, spacing } = useTheme();
  const dispatch = useDispatch();
  const { notices, isLoading } = useSelector((state) => state.notifications);
  const user = useSelector((state) => state.auth.user);

  useEffect(() => {
    dispatch(fetchNotices({ locality: user?.locality?._id || user?.locality }));
  }, [dispatch, user]);

  const onRefresh = () => {
    dispatch(fetchNotices({ locality: user?.locality?._id || user?.locality }));
  };

  const getPriorityBadge = (priority) => {
    switch (priority) {
      case 'CRITICAL':
        return { label: 'CRITICAL', bg: '#FEE2E2', text: '#991B1B' };
      case 'WARNING':
        return { label: 'WARNING', bg: '#FEF3C7', text: '#92400E' };
      default:
        return { label: 'INFO', bg: '#EFF6FF', text: '#1D4ED8' };
    }
  };

  const renderItem = ({ item }) => {
    const badge = getPriorityBadge(item.priority);
    return (
      <AppCard style={styles.card}>
        <View style={styles.cardHeader}>
          <View style={[styles.badge, { backgroundColor: badge.bg }]}>
            <Text style={[styles.badgeText, { color: badge.text }]}>{badge.label}</Text>
          </View>
          <Text style={[styles.timeText, { color: colors.textSecondary }]}>
            {formatDate(item.createdAt)}
          </Text>
        </View>

        <Text style={[styles.title, { color: colors.textPrimary }]}>{item.title}</Text>
        <Text style={[styles.content, { color: colors.textSecondary }]}>{item.content}</Text>

        <View style={[styles.cardFooter, { borderTopColor: colors.border }]}>
          <Text style={[styles.authorTag, { color: colors.secondary }]}>
            Issued by: {item.author?.fullName || 'Community Moderator'}
          </Text>
        </View>
      </AppCard>
    );
  };

  return (
    <AppBackground>
      <SafeAreaView style={styles.container} edges={['bottom']}>
      <Emergency112Bar />

      <View style={[styles.header, { padding: spacing.md }]}>
        <Text style={[styles.headerTitle, { color: colors.textPrimary }]}>
          Community Notice Board
        </Text>
        <Text style={[styles.headerSubtitle, { color: colors.textSecondary }]}>
          Official verified safety bulletins issued by moderators and civic volunteers.
        </Text>
      </View>

      {isLoading && notices.length === 0 ? (
        <LoadingIndicator message="Fetching community bulletins..." />
      ) : notices.length === 0 ? (
        <EmptyState
          icon="📋"
          title="No Active Bulletins"
          description="There are currently no urgent safety warnings or civic notices in your locality."
        />
      ) : (
        <FlatList
          data={notices}
          keyExtractor={(item) => item._id}
          renderItem={renderItem}
          contentContainerStyle={[styles.list, { padding: spacing.md }]}
          refreshControl={
            <RefreshControl refreshing={isLoading} onRefresh={onRefresh} colors={[colors.primary]} />
          }
        />
      )}
    </SafeAreaView>
    </AppBackground>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { marginBottom: 4 },
  headerTitle: { fontSize: 22, fontWeight: 'bold' },
  headerSubtitle: { fontSize: 13, marginTop: 4, lineHeight: 18 },
  list: { flexGrow: 1 },
  card: { marginBottom: 12, padding: 14 },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  badge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 4 },
  badgeText: { fontSize: 10, fontWeight: 'bold' },
  timeText: { fontSize: 11 },
  title: { fontSize: 15, fontWeight: '700', marginTop: 8 },
  content: { fontSize: 13, marginTop: 4, lineHeight: 19 },
  cardFooter: { marginTop: 12, paddingTop: 8, borderTopWidth: 1 },
  authorTag: { fontSize: 11, fontWeight: '600' }
});

export default NoticeBoardScreen;
