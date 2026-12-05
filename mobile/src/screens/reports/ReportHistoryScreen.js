import React, { useState, useEffect } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  StyleSheet,
  View,
  Text,
  FlatList,
  TouchableOpacity,
  RefreshControl
} from 'react-native';
import { useDispatch, useSelector } from 'react-redux';
import { useTheme } from '../../theme/ThemeContext.js';
import { AppBackground } from '../../components/AppBackground.js';
import { AppCard } from '../../components/AppCard.js';
import { EmptyState } from '../../components/EmptyState.js';
import { LoadingIndicator } from '../../components/LoadingIndicator.js';
import { formatDate } from '../../utils/formatters.js';
import { fetchReports, setSelectedReport, setActiveFilter } from '../../redux/slices/reportsSlice.js';

const FILTERS = ['ALL', 'REPORTED', 'COMMUNITY_VERIFIED', 'RESOLVED'];

export const ReportHistoryScreen = ({ navigation }) => {
  const { colors, typography, spacing } = useTheme();
  const dispatch = useDispatch();
  const { reports, activeFilter, isLoading } = useSelector((state) => state.reports);
  const user = useSelector((state) => state.auth.user);

  useEffect(() => {
    dispatch(fetchReports({ locality: user?.locality?._id || user?.locality }));
  }, [dispatch, user]);

  const onRefresh = () => {
    dispatch(fetchReports({ locality: user?.locality?._id || user?.locality }));
  };

  const filtered = reports.filter((r) => {
    if (activeFilter === 'ALL') return true;
    return r.reportStatus === activeFilter;
  });

  const getSeverityBadgeColor = (sev) => {
    switch (sev) {
      case 'CRITICAL':
        return { bg: '#FEE2E2', text: '#991B1B' };
      case 'HIGH':
        return { bg: '#FFEDD5', text: '#C2410C' };
      case 'MEDIUM':
        return { bg: '#FEF3C7', text: '#92400E' };
      default:
        return { bg: '#DCFCE7', text: '#15803D' };
    }
  };

  const renderItem = ({ item }) => {
    const badge = getSeverityBadgeColor(item.severity);
    return (
      <TouchableOpacity
        onPress={() => {
          dispatch(setSelectedReport(item));
          navigation.navigate('ReportDetails', { report: item });
        }}
        activeOpacity={0.8}
      >
        <AppCard style={styles.card}>
          <View style={styles.cardHeader}>
            <View style={[styles.badge, { backgroundColor: badge.bg }]}>
              <Text style={[styles.badgeText, { color: badge.text }]}>{item.severity}</Text>
            </View>
            <Text style={[styles.statusText, { color: colors.primary }]}>{item.reportStatus}</Text>
          </View>

          <Text style={[styles.categoryTag, { color: colors.secondary }]}>
            Category: {item.category}
          </Text>

          <Text style={[styles.cardTitle, { color: colors.textPrimary }]} numberOfLines={2}>
            {item.description}
          </Text>

          <View style={styles.cardFooter}>
            <Text style={[styles.locationText, { color: colors.textSecondary }]}>
              By {item.user?.fullName || 'Anonymous Citizen'}
            </Text>
            <Text style={[styles.timeText, { color: colors.textSecondary }]}>
              {formatDate(item.createdAt)}
            </Text>
          </View>
        </AppCard>
      </TouchableOpacity>
    );
  };

  return (
    <AppBackground>
      <SafeAreaView style={styles.container} edges={['bottom']}>
      {/* Filter Tabs */}
      <View style={[styles.filterBar, { borderBottomColor: colors.border }]}>
        {FILTERS.map((f) => (
          <TouchableOpacity
            key={f}
            onPress={() => dispatch(setActiveFilter(f))}
            style={[
              styles.filterTab,
              activeFilter === f && { borderBottomColor: colors.primary, borderBottomWidth: 2 }
            ]}
          >
            <Text
              style={[
                styles.filterText,
                { color: activeFilter === f ? colors.primary : colors.textSecondary }
              ]}
            >
              {f === 'COMMUNITY_VERIFIED' ? 'VERIFIED' : f}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {isLoading && reports.length === 0 ? (
        <LoadingIndicator text="Fetching locality incident history..." />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon="🛡️"
          title="No Incident Reports"
          description="Your locality currently has no reported incidents under this filter."
          actionLabel="Report an Issue"
          onAction={() => navigation.navigate('ReportIncident')}
        />
      ) : (
        <FlatList
          data={filtered}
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
  filterBar: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    paddingHorizontal: 8
  },
  filterTab: {
    paddingVertical: 12,
    paddingHorizontal: 12,
    marginRight: 4
  },
  filterText: { fontSize: 12, fontWeight: '700' },
  list: { flexGrow: 1 },
  card: { marginBottom: 12, padding: 14 },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  badge: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 4 },
  badgeText: { fontSize: 10, fontWeight: 'bold' },
  statusText: { fontSize: 11, fontWeight: '700' },
  categoryTag: { fontSize: 11, fontWeight: '600', marginTop: 6 },
  cardTitle: { fontSize: 14, fontWeight: '600', marginTop: 4, lineHeight: 19 },
  cardFooter: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 10 },
  locationText: { fontSize: 11 },
  timeText: { fontSize: 11 }
});

export default ReportHistoryScreen;
