import React, { useState } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  StyleSheet,
  View,
  Text,
  ScrollView,
  Alert
} from 'react-native';
import { useTheme } from '../../theme/ThemeContext.js';
import { AppBackground } from '../../components/AppBackground.js';
import { AppCard } from '../../components/AppCard.js';
import { AppButton } from '../../components/AppButton.js';
import { Emergency112Bar } from '../../components/Emergency112Bar.js';

export const ReportDetailsScreen = ({ route, navigation }) => {
  const { colors, typography, spacing } = useTheme();
  const { report } = route.params || {};

  const [votes, setVotes] = useState(report?.verification_votes || 3);
  const [hasVoted, setHasVoted] = useState(false);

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

  const handleVerifyVote = () => {
    if (hasVoted) return;
    setVotes((v) => v + 1);
    setHasVoted(true);
    Alert.alert('Vote Recorded', 'Thank you for verifying this community incident.');
  };

  return (
    <AppBackground>
      <SafeAreaView style={styles.container} edges={['bottom']}>
      <Emergency112Bar />

      <ScrollView contentContainerStyle={{ padding: spacing.base, paddingBottom: 32 }}>
        <View style={styles.header}>
          <Text style={[typography.caption, { color: colors.primary, fontWeight: '700' }]}>
            {report.category?.replace('_', ' ')}
          </Text>
          <Text style={[typography.h2, { color: colors.textPrimary, marginTop: 4 }]}>
            {report.title}
          </Text>
        </View>

        {/* Status & Severity Card */}
        <AppCard style={styles.card}>
          <View style={styles.rowBetween}>
            <Text style={[typography.bodySmall, { color: colors.textSecondary }]}>Status:</Text>
            <Text style={[typography.subtitle, { color: colors.primary }]}>{report.status}</Text>
          </View>
          <View style={[styles.rowBetween, { marginTop: 8 }]}>
            <Text style={[typography.bodySmall, { color: colors.textSecondary }]}>Severity:</Text>
            <Text style={[typography.subtitle, { color: colors.warning }]}>{report.severity || 'MEDIUM'}</Text>
          </View>
          <View style={[styles.rowBetween, { marginTop: 8 }]}>
            <Text style={[typography.bodySmall, { color: colors.textSecondary }]}>Community Votes:</Text>
            <Text style={[typography.subtitle, { color: colors.textPrimary }]}>{votes} verifications</Text>
          </View>
        </AppCard>

        {/* Description */}
        <AppCard style={styles.card}>
          <Text style={[typography.h3, { color: colors.textPrimary, marginBottom: 6 }]}>
            Description
          </Text>
          <Text style={[typography.body, { color: colors.textSecondary, lineHeight: 22 }]}>
            {report.description}
          </Text>
        </AppCard>

        {/* Location & Privacy Notice */}
        <AppCard style={styles.card}>
          <Text style={[typography.h3, { color: colors.textPrimary, marginBottom: 4 }]}>
            Location
          </Text>
          <Text style={[typography.body, { color: colors.textPrimary }]}>
            📍 {report.approx_location_name}
          </Text>
          <View style={[styles.privacyNotice, { backgroundColor: colors.infoBg, borderColor: colors.info }]}>
            <Text style={[typography.caption, { color: colors.info, lineHeight: 16 }]}>
              🔒 Privacy Protected: Map coordinates shown on the public community map are fuzzed to protect victim and resident anonymity.
            </Text>
          </View>
        </AppCard>

        {/* Community Actions */}
        <View style={styles.actions}>
          <AppButton
            title={hasVoted ? '✓ Verified by You' : '👍 Verify This Report'}
            onPress={handleVerifyVote}
            disabled={hasVoted}
            variant={hasVoted ? 'outline' : 'primary'}
            size="lg"
            style={{ marginBottom: 12 }}
          />

          <AppButton
            title="💬 Open Discussion Thread"
            onPress={() => navigation.navigate('DiscussionThreads', { reportId: report._id })}
            variant="outline"
            size="md"
          />
        </View>
      </ScrollView>
    </SafeAreaView>
    </AppBackground>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1
  },
  header: {
    marginBottom: 16
  },
  card: {
    marginBottom: 12
  },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center'
  },
  privacyNotice: {
    marginTop: 10,
    padding: 10,
    borderRadius: 8,
    borderWidth: 1
  },
  actions: {
    marginTop: 8
  }
});

export default ReportDetailsScreen;

