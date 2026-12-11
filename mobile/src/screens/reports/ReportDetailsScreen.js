import React, { useState, useEffect, useCallback } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StyleSheet, View, Text, ScrollView, Alert } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useDispatch, useSelector } from 'react-redux';
import { useTheme } from '../../theme/ThemeContext.js';
import { AppBackground } from '../../components/AppBackground.js';
import { AppCard } from '../../components/AppCard.js';
import { AppButton } from '../../components/AppButton.js';
import { formatDate } from '../../utils/formatters.js';
import reportApi from '../../services/reportApi.js';
import { upsertReport, verifyReportThunk } from '../../redux/slices/reportsSlice.js';
import chatSocket from '../../services/chatSocket.js';

const STEPS = ['REPORTED', 'COMMUNITY_VERIFIED', 'UNDER_REVIEW', 'RESOLVED'];

export const ReportDetailsScreen = ({ route, navigation }) => {
  const { colors, typography, spacing } = useTheme();
  const dispatch = useDispatch();
  const user = useSelector((state) => state.auth.user);
  const reduxReport = useSelector((state) => state.reports.selectedReport);
  const { isVerifying } = useSelector((state) => state.reports);

  const initialReport = route?.params?.report || reduxReport;
  const [report, setReport] = useState(initialReport || null);

  const refreshReport = useCallback(async () => {
    const id = initialReport?._id;
    if (!id) return;
    try {
      const res = await reportApi.getReportById(id);
      const fresh = res?.data?.report;
      if (fresh) {
        setReport(fresh);
        dispatch(upsertReport(fresh));
      }
    } catch (e) {
      // Non-blocking fallback to route params
    }
  }, [initialReport?._id, dispatch]);

  useEffect(() => {
    refreshReport();
    const unsub = navigation?.addListener?.('focus', refreshReport);
    return unsub;
  }, [refreshReport, navigation]);

  useEffect(() => {
    const unsubSocket = chatSocket.on('report_status_updated', (payload) => {
      if (payload?.report?._id === report?._id) {
        setReport(payload.report);
        dispatch(upsertReport(payload.report));
      }
    });
    return unsubSocket;
  }, [report?._id, dispatch]);

  if (!report) {
    return (
      <AppBackground>
        <SafeAreaView style={styles.container} edges={['bottom']}>
          <Text style={[typography.body, { color: colors.textSecondary, padding: 24 }]}>
            No report details available.
          </Text>
        </SafeAreaView>
      </AppBackground>
    );
  }

  const reportStatus = report.reportStatus || report.status || 'REPORTED';
  const reportText = report.sanitizedDescription || report.description || 'No description provided.';
  const coordsLabel =
    report.latitude != null && report.longitude != null
      ? `${Number(report.latitude).toFixed(3)}° N, ${Number(report.longitude).toFixed(3)}° E`
      : null;

  const verificationCount = Math.max(
    report.verificationCount || 0,
    Array.isArray(report.verifiedBy) ? report.verifiedBy.length : 0
  );
  const hasVerifiedByMe = Boolean(
    report.hasVerified ||
      (Array.isArray(report.verifiedBy) &&
        report.verifiedBy.some((v) => String(v?._id || v) === String(user?._id)))
  );
  const isClosedState = reportStatus === 'RESOLVED' || reportStatus === 'DISMISSED';

  const getStatusMeta = (st) => {
    switch (st) {
      case 'RESOLVED':
        return { label: 'RESOLVED', bg: colors.successBg, fg: colors.success, icon: 'checkmark-done-circle' };
      case 'UNDER_REVIEW':
        return { label: 'UNDER REVIEW', bg: colors.warningBg, fg: colors.warning, icon: 'search' };
      case 'COMMUNITY_VERIFIED':
        return { label: 'VERIFIED', bg: colors.infoBg, fg: colors.info, icon: 'shield-checkmark' };
      case 'DISMISSED':
        return { label: 'DISMISSED', bg: colors.surfaceSecondary, fg: colors.textMuted, icon: 'close-circle' };
      default:
        return { label: 'REPORTED', bg: colors.primaryLight, fg: colors.primary, icon: 'alert-circle' };
    }
  };

  const statusMeta = getStatusMeta(reportStatus);
  const currentStepIndex = STEPS.indexOf(reportStatus);

  const handleVerifyOnce = async () => {
    if (hasVerifiedByMe || isVerifying || isClosedState) return;
    try {
      const updated = await dispatch(
        verifyReportThunk({ reportId: report._id, notes: 'Confirmed by community member' })
      ).unwrap();
      if (updated) {
        setReport(updated);
      }
      Alert.alert('Verified', 'Thank you. This report is verified and locked so you do not need to verify again.');
    } catch (err) {
      Alert.alert('Verification Failed', String(err));
    }
  };

  return (
    <AppBackground>
      <SafeAreaView style={styles.container} edges={['bottom']}>
        <ScrollView contentContainerStyle={{ padding: spacing.base, paddingBottom: 32 }}>
          <View style={styles.header}>
            <Text style={[typography.caption, { color: colors.primary, fontWeight: '700' }]}>
              {(report.category || 'SAFETY_CONCERN').replace(/_/g, ' ')}
            </Text>
            <Text style={[typography.h2, { color: colors.textPrimary, marginTop: 4 }]}>
              Incident Report
            </Text>
            {report.createdAt ? (
              <Text style={[typography.caption, { color: colors.textMuted, marginTop: 4 }]}>
                Logged {formatDate(report.createdAt)} • By{' '}
                {report.isAnonymous ? 'Anonymous Citizen' : report.user?.fullName || 'Neighbor'}
              </Text>
            ) : null}
          </View>

          {/* Status & Police / Moderator Official Action Card */}
          <AppCard style={styles.card}>
            <View style={styles.rowBetween}>
              <Text style={[typography.subtitle, { color: colors.textPrimary }]}>Report Status</Text>
              <View style={[styles.statusBadge, { backgroundColor: statusMeta.bg }]}>
                <Ionicons name={statusMeta.icon} size={14} color={statusMeta.fg} style={{ marginRight: 5 }} />
                <Text style={{ color: statusMeta.fg, fontSize: 12, fontWeight: '800' }}>
                  {statusMeta.label}
                </Text>
              </View>
            </View>

            {/* 4-Step Resolution Progress */}
            {reportStatus !== 'DISMISSED' && (
              <View style={styles.stepsRow}>
                {STEPS.map((st, idx) => {
                  const done = currentStepIndex >= idx;
                  return (
                    <View key={st} style={styles.stepItem}>
                      <View
                        style={[
                          styles.stepBar,
                          { backgroundColor: done ? colors.primary : colors.border }
                        ]}
                      />
                      <Text
                        style={[
                          styles.stepLabel,
                          { color: done ? colors.textPrimary : colors.textMuted }
                        ]}
                        numberOfLines={1}
                      >
                        {st === 'COMMUNITY_VERIFIED'
                          ? 'Verified'
                          : st === 'UNDER_REVIEW'
                          ? 'Review'
                          : st === 'RESOLVED'
                          ? 'Resolved'
                          : 'Reported'}
                      </Text>
                    </View>
                  );
                })}
              </View>
            )}

            <View style={[styles.divider, { backgroundColor: colors.divider }]} />

            <View style={styles.rowBetween}>
              <Text style={[typography.bodySmall, { color: colors.textSecondary }]}>Severity Level</Text>
              <Text style={[typography.subtitle, { color: colors.warning }]}>{report.severity || 'MEDIUM'}</Text>
            </View>

            <View style={[styles.rowBetween, { marginTop: 8 }]}>
              <Text style={[typography.bodySmall, { color: colors.textSecondary }]}>Verifications</Text>
              <Text style={[typography.subtitle, { color: colors.success }]}>
                {verificationCount} confirmation{verificationCount === 1 ? '' : 's'}
              </Text>
            </View>

            {/* Official Authority Action Box */}
            <View
              style={[
                styles.actionBox,
                {
                  backgroundColor: report.actionTaken ? statusMeta.bg : colors.surfaceSecondary,
                  borderColor: report.actionTaken ? statusMeta.fg + '55' : colors.border
                }
              ]}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 4 }}>
                <Ionicons
                  name="shield-checkmark-outline"
                  size={15}
                  color={report.actionTaken ? statusMeta.fg : colors.textMuted}
                  style={{ marginRight: 6 }}
                />
                <Text
                  style={[
                    typography.caption,
                    { color: report.actionTaken ? statusMeta.fg : colors.textMuted, fontWeight: '800' }
                  ]}
                >
                  POLICE / MODERATOR ACTION
                </Text>
              </View>
              <Text style={[typography.body, { color: colors.textPrimary, fontWeight: '600' }]}>
                {report.actionTaken || 'Awaiting review by locality moderator or police command.'}
              </Text>
              {report.resolutionNotes ? (
                <Text style={[typography.bodySmall, { color: colors.textSecondary, marginTop: 4 }]}>
                  {report.resolutionNotes}
                </Text>
              ) : null}
              {report.reviewedBy?.fullName ? (
                <Text style={[typography.caption, { color: colors.textMuted, marginTop: 6 }]}>
                  Updated by {report.reviewedBy.fullName} ({report.reviewedBy.role?.replace(/_/g, ' ')})
                  {report.reviewedAt ? ` • ${formatDate(report.reviewedAt)}` : ''}
                </Text>
              ) : null}
            </View>
          </AppCard>

          {/* Description */}
          <AppCard style={styles.card}>
            <Text style={[typography.h3, { color: colors.textPrimary, marginBottom: 6 }]}>Description</Text>
            <Text style={[typography.body, { color: colors.textSecondary, lineHeight: 22 }]}>{reportText}</Text>
          </AppCard>

          {/* Action Timeline if present */}
          {Array.isArray(report.actionHistory) && report.actionHistory.length > 0 && (
            <AppCard style={styles.card}>
              <Text style={[typography.h3, { color: colors.textPrimary, marginBottom: 10 }]}>
                Status Timeline
              </Text>
              {report.actionHistory.map((h, i) => (
                <View key={i} style={[styles.historyRow, i > 0 && { borderTopColor: colors.divider, borderTopWidth: 1, paddingTop: 10, marginTop: 10 }]}>
                  <Text style={[typography.subtitle, { color: colors.primary, fontSize: 12 }]}>
                    {String(h.status || '').replace(/_/g, ' ')} • {h.actionTaken}
                  </Text>
                  {h.notes ? (
                    <Text style={[typography.caption, { color: colors.textSecondary, marginTop: 2 }]}>{h.notes}</Text>
                  ) : null}
                  <Text style={[typography.caption, { color: colors.textMuted, marginTop: 2 }]}>
                    {h.actorName || 'System'} • {formatDate(h.createdAt)}
                  </Text>
                </View>
              ))}
            </AppCard>
          )}

          {/* Location & Privacy */}
          <AppCard style={styles.card}>
            <Text style={[typography.h3, { color: colors.textPrimary, marginBottom: 4 }]}>Locality & Area</Text>
            <Text style={[typography.body, { color: colors.textPrimary }]}>
              {report.locality?.name || coordsLabel || 'Locality Ward'}
            </Text>
            {coordsLabel && report.locality?.name ? (
              <Text style={[typography.caption, { color: colors.textMuted, marginTop: 2 }]}>
                Approx. area: {coordsLabel}
              </Text>
            ) : null}
          </AppCard>

          {/* Actions: One-Time Verify + Group Chat */}
          <View style={styles.actions}>
            {hasVerifiedByMe || isClosedState ? (
              <View
                style={[
                  styles.verifiedLockedPill,
                  { backgroundColor: colors.successBg, borderColor: colors.success + '55' }
                ]}
              >
                <Ionicons name="checkmark-circle" size={18} color={colors.success} style={{ marginRight: 8 }} />
                <Text style={[typography.subtitle, { color: colors.success }]}>
                  {isClosedState
                    ? `Report Closed (${statusMeta.label})`
                    : `Verified by You (${verificationCount})`}
                </Text>
              </View>
            ) : (
              <AppButton
                title={isVerifying ? 'Verifying...' : 'Verify / Confirm Report'}
                onPress={handleVerifyOnce}
                loading={isVerifying}
                variant="outline"
                size="md"
                style={{ marginBottom: 10 }}
                icon={<Ionicons name="shield-checkmark-outline" size={18} color={colors.primary} />}
              />
            )}

            {!isClosedState && (
              <AppButton
                title="Open Locality Group Chat"
                onPress={() => navigation.navigate('DiscussionThreads', { reportId: report._id })}
                variant="primary"
                size="lg"
                icon={<Ionicons name="chatbubbles-outline" size={18} color="#FFFFFF" />}
              />
            )}
          </View>
        </ScrollView>
      </SafeAreaView>
    </AppBackground>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { marginBottom: 14 },
  card: { marginBottom: 12 },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center'
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 10
  },
  stepsRow: {
    flexDirection: 'row',
    gap: 6,
    marginTop: 14
  },
  stepItem: {
    flex: 1
  },
  stepBar: {
    height: 4,
    borderRadius: 2,
    marginBottom: 4
  },
  stepLabel: {
    fontSize: 10,
    fontWeight: '700',
    textAlign: 'center'
  },
  divider: {
    height: 1,
    marginVertical: 12
  },
  actionBox: {
    marginTop: 12,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1
  },
  historyRow: {},
  actions: {
    marginTop: 6
  },
  verifiedLockedPill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    borderRadius: 14,
    borderWidth: 1,
    marginBottom: 10
  }
});

export default ReportDetailsScreen;
