import React, { useState } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  StyleSheet,
  View,
  Text,
  ScrollView,
  Switch,
  Platform,
  Alert,
  TouchableOpacity
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../theme/ThemeContext.js';
import { AppBackground } from '../../components/AppBackground.js';
import { AppCard } from '../../components/AppCard.js';
import { ServerConnectionModal } from '../../components/ServerConnectionModal.js';
import { getCurrentServerUrl } from '../../services/api.js';

export const SettingsScreen = () => {
  const { colors, typography, spacing, isDark, toggleTheme } = useTheme();

  const [volunteerOptIn, setVolunteerOptIn] = useState(false);
  const [fuzzedLocationOnly, setFuzzedLocationOnly] = useState(true);
  const [serverModalVisible, setServerModalVisible] = useState(false);
  const [serverUrl, setServerUrl] = useState(getCurrentServerUrl());

  const explainLocation = () => {
    Alert.alert(
      'Location Privacy Explained',
      'SafeCircle NEVER tracks your location in the background.\n\nGPS is queried only when:\n1. You trigger Emergency SOS\n2. You submit a report (which is fuzzed to ~150m for community view)\n3. You explicitly opt to share temporary location with a neighbor helper.'
    );
  };

  return (
    <AppBackground>
      <SafeAreaView style={styles.container} edges={['bottom']}>
        <ScrollView contentContainerStyle={{ padding: spacing.base, paddingBottom: 32 }}>
        <Text style={[typography.h2, { color: colors.textPrimary, marginBottom: 16 }]}>
          Settings & Privacy
        </Text>

        {/* Theme Settings */}
        <AppCard style={styles.card}>
          <Text style={[typography.subtitle, { color: colors.textPrimary, marginBottom: 12 }]}>
            Appearance
          </Text>
          <View style={styles.settingRow}>
            <View style={{ flex: 1 }}>
              <Text style={[typography.body, { color: colors.textPrimary }]}>Dark Mode</Text>
              <Text style={[typography.caption, { color: colors.textSecondary }]}>
                High-contrast dark palette for night safety
              </Text>
            </View>
            <Switch
              value={isDark}
              onValueChange={toggleTheme}
              trackColor={{ false: colors.border, true: colors.primary }}
              thumbColor={Platform.OS === 'android' ? (isDark ? '#FFFFFF' : '#F4F3F4') : undefined}
            />
          </View>
        </AppCard>

        {/* Privacy & Location Controls */}
        <AppCard style={styles.card}>
          <Text style={[typography.subtitle, { color: colors.textPrimary, marginBottom: 12 }]}>
            Location Privacy
          </Text>

          <View style={styles.settingRow}>
            <View style={{ flex: 1, marginRight: 12 }}>
              <Text style={[typography.body, { color: colors.textPrimary }]}>
                Coordinate Fuzzing (150m Grid)
              </Text>
              <Text style={[typography.caption, { color: colors.textSecondary, marginTop: 2 }]}>
                Always blur precise household coordinates on public feeds.
              </Text>
            </View>
            <Switch
              value={fuzzedLocationOnly}
              onValueChange={setFuzzedLocationOnly}
              trackColor={{ false: colors.border, true: colors.primary }}
            />
          </View>

          <View style={[styles.divider, { backgroundColor: colors.border }]} />

          <View style={styles.settingRow}>
            <View style={{ flex: 1, marginRight: 12 }}>
              <Text style={[typography.body, { color: colors.textPrimary }]}>
                Volunteer Safety Alerts
              </Text>
              <Text style={[typography.caption, { color: colors.textSecondary, marginTop: 2 }]}>
                Receive alerts when a neighbor in your immediate area requests mutual aid.
              </Text>
            </View>
            <Switch
              value={volunteerOptIn}
              onValueChange={setVolunteerOptIn}
              trackColor={{ false: colors.border, true: colors.secondary }}
            />
          </View>

          <View style={[styles.divider, { backgroundColor: colors.border }]} />

          <Text
            onPress={explainLocation}
            style={[typography.caption, { color: colors.primary, fontWeight: '700', paddingVertical: 4 }]}
          >
            ℹ️ Tap to read full Location Privacy Policy
          </Text>
        </AppCard>

        {/* Legal & Emergency Disclaimers */}
        <AppCard style={styles.card}>
          <Text style={[typography.subtitle, { color: colors.textPrimary, marginBottom: 8 }]}>
            Emergency Disclaimer
          </Text>
          <Text style={[typography.bodySmall, { color: colors.textSecondary, lineHeight: 18 }]}>
            SafeCircle is a peer-to-peer hyperlocal community mutual-aid system. It is strictly not a replacement for official police or medical emergency helplines. In any critical life emergency, always dial 112 directly.
          </Text>
          <Text style={[typography.caption, { color: colors.textMuted, marginTop: 10 }]}>
            SafeCircle v1.0.0 (Android-first Release)
          </Text>
        </AppCard>

        {/* Server Connection Override */}
        <AppCard style={styles.card}>
          <TouchableOpacity
            style={styles.settingRow}
            activeOpacity={0.75}
            onPress={() => setServerModalVisible(true)}
          >
            <View style={{ flex: 1, marginRight: 12 }}>
              <Text style={[typography.body, { color: colors.textPrimary }]}>Backend Server URL</Text>
              <Text style={[typography.caption, { color: colors.textSecondary, marginTop: 2 }]} numberOfLines={1}>
                {serverUrl}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
          </TouchableOpacity>
        </AppCard>
      </ScrollView>

      <ServerConnectionModal
        visible={serverModalVisible}
        onClose={() => setServerModalVisible(false)}
        onSaved={(newUrl) => setServerUrl(newUrl)}
      />
    </SafeAreaView>
    </AppBackground>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1
  },
  card: {
    marginBottom: 12
  },
  settingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 4
  },
  divider: {
    height: 1,
    marginVertical: 12
  }
});

export default SettingsScreen;

