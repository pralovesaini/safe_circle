import React, { useEffect, useCallback } from 'react';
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
import { useDispatch, useSelector } from 'react-redux';
import { useTheme } from '../../theme/ThemeContext.js';
import { AppBackground } from '../../components/AppBackground.js';
import { AppCard } from '../../components/AppCard.js';
import { EmptyState } from '../../components/EmptyState.js';
import { LoadingIndicator } from '../../components/LoadingIndicator.js';
import { formatDate } from '../../utils/formatters.js';
import {
  fetchReports,
  setSelectedReport,
  setActiveFilter,
  upsertReport
} from '../../redux/slices/reportsSlice.js';
import chatSocket from '../../services/chatSocket.js';

const FILTERS = ['ALL', 'REPORTED', 'COMMUNITY_VERIFIED', 'UNDER_REVIEW', 'RESOLVED'];

const FILTER_LABELS = {
  ALL: 'All',
  REPORTED: 'Reported',
  COMMUNITY_VERIFIED: 'Verified',
  UNDER_REVIEW: 'In Review',
  RESOLVED: 'Resolved'
};

export const ReportHistoryScreen = ({ navigation }) => {
  const { colors, spacing } = useTheme();
  const dispatch = useDispatch();
  const { reports, activeFilter, isLoading } = useSelector((state) => state.reports);
  const user = useSelector((state) => state.auth.user);
  const localityId = useSelector(
    (state) =>
      state.locality.selectedLocality?._id ||
      state.locality.currentLocality?._id ||
      state.auth.user?.locality?._id ||
      state.auth.user?.locality
  );

  const loadReports = useCallback(() => {
    if (localityId && localityId !== 'real_gps_loc') {
      dispatch(fetchReports({ locality: localityId }));
    } else {
      dispatch(fetchReports({}));
    }
  }, [dispatch, localityId]);

  useEffect(() => {
    loadReports();
    const unsubFocus = navigation.addListener('focus', loadReports);
    return unsubFocus;
  }, [loadReports, navigation]);

  useEffect(() => {
    chatSocket.connect();
    const unsubReport = chatSocket.on('report_status_updated', (payload) => {
      if (payload?.report) {
        dispatch(upsertReport(payload.report));
      }
    });
    return unsubReport;
  }, [dispatch]);

  const filtered = reports.filter((r) => {
    if (activeFilter === 'ALL') return true;
    return (r.reportStatus || r.status) === activeFilter;
  });

  const getStatusStyle = (status) => {
    switch (status) {
      case 'RESOLVED':
        return { bg: colors.successBg, text: colors.success, icon: 'checkmark-done-circle' };
      case 'UNDER_REVIEW':
        return { bg: colors.warningBg, text: colors.warning, icon: 'search' };
      case 'COMMUNITY_VERIFIED':
        return { bg: colors.infoBg, text: colors.info, icon: 'shield-checkmark' };
      case 'DISMISSED':
        return { bg: colors.surfaceSecondary, text: colors.textMuted, icon: 'close-circle' };
      default:
        return { bg: colors.primaryLight, text: colors.primary, icon: 'alert-circle' };
    }
  };

  const getSeverityBadgeColor = (sev) => {
    switch (sev) {
      case 'CRITICAL':
        return { bg: colors.emergencyBg, text: colors.emergency };
      case 'HIGH':
        return { bg: colors.warningBg, text: colors.warning };
      case 'MEDIUM':
        return { bg: colors.infoBg, text: colors.info };
      default:
        return { bg: colors.successBg, text: colors.success };
    }
  };

  const renderItem = ({ item }) => {
    const sevBadge = getSeverityBadgeColor(item.severity);
    const status = item.reportStatus || item.status || 'REPORTED';
    const stStyle = getStatusStyle(status);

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
            <View style={[styles.badge, { backgroundColor: sevBadge.bg }]}>
              <Text style={[styles.badgeText, { color: sevBadge.text }]}>{item.severity || 'MEDIUM'}</Text>
            </View>

            <View style={[styles.statusChip, { backgroundColor: stStyle.bg }]}>
              <Ionicons name={stStyle.icon} size={12} color={stStyle.text} style={{ marginRight: 4 }} />
              <Text style={[styles.statusText, { color: stStyle.text }]}>
                {status === 'COMMUNITY_VERIFIED' ? 'VERIFIED' : status.replace(/_/g, ' ')}
              </Text>
            </View>
          </View>

          <Text style={[styles.categoryTag, { color: colors.primary }]}>
            {(item.category || 'SAFETY_CONCERN').replace(/_/g, ' ')}
          </Text>

          <Text style={[styles.cardTitle, { color: colors.textPrimary }]} numberOfLines={2}>
            {item.sanitizedDescription || item.description}
          </Text>

          {item.actionTaken ? (
            <View style={[styles.actionBanner, { backgroundColor: stStyle.bg, borderColor: stStyle.text + '44' }]}>
              <Ionicons name="shield-outline" size={14} color={stStyle.text} style={{ marginRight: 6 }} />
              <Text style={[styles.actionBannerText, { color: colors.textPrimary }]} numberOfLines={2}>
                Action: {item.actionTaken}
              </Text>
            </View>
          ) : null}

          <View style={styles.cardFooter}>
            <Text style={[styles.locationText, { color: colors.textSecondary }]}>
              By {item.isAnonymous ? 'Anonymous Citizen' : item.user?.fullName || 'Neighbor'}
              {(item.verificationCount || item.verifiedBy?.length || 0) > 0
                ? ` • ✓ ${item.verificationCount || item.verifiedBy.length}`
                : ''}
            </Text>
            <Text style={[styles.timeText, { color: colors.textMuted }]}>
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
        <View style={[styles.filterWrapper, { borderBottomColor: colors.divider }]}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.filterBar}
          >
            {FILTERS.map((f) => {
              const active = activeFilter === f;
              return (
                <TouchableOpacity
                  key={f}
                  onPress={() => dispatch(setActiveFilter(f))}
                  style={[
                    styles.filterPill,
                    {
                      backgroundColor: active ? colors.primary : colors.surfaceSecondary,
                      borderColor: active ? colors.primary : colors.border
                    }
                  ]}
                >
                  <Text
                    style={[
                      styles.filterText,
                      { color: active ? '#FFFFFF' : colors.textSecondary }
                    ]}
                  >
                    {FILTER_LABELS[f] || f}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>

        {isLoading && reports.length === 0 ? (
          <LoadingIndicator message="Fetching locality incident history..." />
        ) : (
          <FlatList
            data={filtered}
            keyExtractor={(item) => item._id}
            renderItem={renderItem}
            contentContainerStyle={{ padding: spacing.base, paddingBottom: 32, flexGrow: 1 }}
            refreshControl={<RefreshControl refreshing={isLoading} onRefresh={loadReports} />}
            ListEmptyComponent={
              <EmptyState
                icon="🛡️"
                title="No Incident Reports"
                description="Your locality currently has no reported incidents under this filter."
                actionLabel="Report an Issue"
                onAction={() => navigation.navigate('ReportIncident')}
              />
            }
          />
        )}
      </SafeAreaView>
    </AppBackground>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  filterWrapper: {
    borderBottomWidth: 1,
    paddingVertical: 10
  },
  filterBar: {
    paddingHorizontal: 14,
    gap: 8
  },
  filterPill: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 16,
    borderWidth: 1
  },
  filterText: {
    fontSize: 12,
    fontWeight: '700'
  },
  card: {
    marginBottom: 12
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8
  },
  badge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6
  },
  badgeText: {
    fontSize: 10,
    fontWeight: '800'
  },
  statusChip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 10
  },
  statusText: {
    fontSize: 10,
    fontWeight: '800'
  },
  categoryTag: {
    fontSize: 11,
    fontWeight: '700',
    marginBottom: 4
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: '600',
    lineHeight: 21,
    marginBottom: 10
  },
  actionBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 10,
    borderWidth: 1,
    marginBottom: 10
  },
  actionBannerText: {
    fontSize: 12,
    fontWeight: '700',
    flex: 1
  },
  cardFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center'
  },
  locationText: {
    fontSize: 12
  },
  timeText: {
    fontSize: 11
  }
});

export default ReportHistoryScreen;
