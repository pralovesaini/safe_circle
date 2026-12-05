import React from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StyleSheet, View, Text, ScrollView } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../theme/ThemeContext.js';
import { AppBackground } from '../../components/AppBackground.js';
import { AppCard } from '../../components/AppCard.js';
import { AppButton } from '../../components/AppButton.js';
import { formatDate } from '../../utils/formatters.js';

export const ReportDetailsScreen = ({ route, navigation }) => {
  const { colors, typography, spacing } = useTheme();
  const { report } = route.params || {};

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
                Logged {formatDate(report.createdAt)} • By {report.isAnonymous ? 'Anonymous Citizen' : report.user?.fullName || 'Neighbor'}
              </Text>
            ) : null}
          </View>

          {/* Status & Severity Card */}
          <AppCard style={styles.card}>
            <View style={styles.rowBetween}>
              <Text style={[typography.bodySmall, { color: colors.textSecondary }]}>Status</Text>
              <Text style={[typography.subtitle, { color: colors.primary }]}>
                {reportStatus.replace(/_/g, ' ')}
              </Text>
            </View>
            <View style={[styles.rowBetween, { marginTop: 10 }]}>
              <Text style={[typography.bodySmall, { color: colors.textSecondary }]}>Severity</Text>
              <Text style={[typography.subtitle, { color: colors.warning }]}>
                {report.severity || 'MEDIUM'}
              </Text>
            </View>
          </AppCard>

          {/* Description */}
          <AppCard style={styles.card}>
            <Text style={[typography.h3, { color: colors.textPrimary, marginBottom: 6 }]}>
              Description
            </Text>
            <Text style={[typography.body, { color: colors.textSecondary, lineHeight: 22 }]}>
              {reportText}
            </Text>
          </AppCard>

          {/* Location & Privacy Notice */}
          <AppCard style={styles.card}>
            <Text style={[typography.h3, { color: colors.textPrimary, marginBottom: 4 }]}>
              Locality & Area
            </Text>
            <Text style={[typography.body, { color: colors.textPrimary }]}>
              {report.locality?.name || coordsLabel || 'Locality Ward'}
            </Text>
            {coordsLabel && report.locality?.name ? (
              <Text style={[typography.caption, { color: colors.textMuted, marginTop: 2 }]}>
                Approx. area: {coordsLabel}
              </Text>
            ) : null}
            <View style={[styles.privacyNotice, { backgroundColor: colors.infoBg, borderColor: colors.info }]}>
              <Text style={[typography.caption, { color: colors.info, lineHeight: 16 }]}>
                Privacy Protected: PII is automatically sanitized and map coordinates are fuzzed on public community feeds.
              </Text>
            </View>
          </AppCard>

          <View style={styles.actions}>
            <AppButton
              title="Open Locality Group Chat"
              onPress={() => navigation.navigate('DiscussionThreads', { reportId: report._id })}
              variant="primary"
              size="lg"
              icon={<Ionicons name="chatbubbles-outline" size={18} color="#FFFFFF" />}
            />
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
  privacyNotice: {
    marginTop: 10,
    padding: 10,
    borderRadius: 10,
    borderWidth: 1
  },
  actions: {
    marginTop: 8
  }
});

export default ReportDetailsScreen;
