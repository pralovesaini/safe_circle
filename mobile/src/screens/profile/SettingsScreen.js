import React, { useState, useEffect } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  StyleSheet,
  View,
  Text,
  ScrollView,
  Switch,
  Alert,
  TouchableOpacity
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../theme/ThemeContext.js';
import { AppBackground } from '../../components/AppBackground.js';
import { AppCard } from '../../components/AppCard.js';
import { ServerConnectionModal } from '../../components/ServerConnectionModal.js';
import { getCurrentServerUrl } from '../../services/api.js';
import secureStorage from '../../services/secureStorage.js';
import notificationService, { NOTIF_PREF_KEY } from '../../services/notificationService.js';
import { STORAGE_KEYS } from '../../constants';

export const SettingsScreen = () => {
  const { colors, typography, spacing, isDark, toggleTheme } = useTheme();

  const [notificationsEnabled, setNotificationsEnabled] = useState(true);
  const [volunteerOptIn, setVolunteerOptIn] = useState(false);
  const [fuzzedLocationOnly, setFuzzedLocationOnly] = useState(true);
  const [serverModalVisible, setServerModalVisible] = useState(false);
  const [serverUrl, setServerUrl] = useState(getCurrentServerUrl());

  useEffect(() => {
    notificationService.isPreferenceEnabled().then(setNotificationsEnabled).catch(() => {});
    secureStorage.getItem(STORAGE_KEYS.COORDINATE_FUZZING).then((val) => {
      if (typeof val === 'boolean') setFuzzedLocationOnly(val);
    }).catch(() => {});
    secureStorage.getItem('safecircle_volunteer_alerts').then((val) => {
      if (typeof val === 'boolean') setVolunteerOptIn(val);
    }).catch(() => {});
  }, []);

  const handleToggleNotifications = async (next) => {
    if (next) {
      await notificationService.requestPermissionIfNeeded();
    }
    setNotificationsEnabled(next);
    await secureStorage.setItem(NOTIF_PREF_KEY, next).catch(() => {});
  };

  const handleToggleFuzzing = async (next) => {
    setFuzzedLocationOnly(next);
    await secureStorage.setItem(STORAGE_KEYS.COORDINATE_FUZZING, next).catch(() => {});
  };

  const handleToggleVolunteer = async (next) => {
    setVolunteerOptIn(next);
    await secureStorage.setItem('safecircle_volunteer_alerts', next).catch(() => {});
  };

  const explainLocation = () => {
    Alert.alert(
      'Location Privacy Explained',
      'SafeCircle NEVER tracks your location in the background.\n\nGPS is queried only when:\n1. You trigger Emergency SOS\n2. You submit a report (coordinates are fuzzed for public community view)\n3. You explicitly opt to share temporary live location.'
    );
  };

  return (
    <AppBackground>
      <SafeAreaView style={styles.container} edges={['bottom']}>
        <ScrollView contentContainerStyle={{ padding: spacing.base, paddingBottom: 32 }}>
          <Text style={[typography.h2, { color: colors.textPrimary, marginBottom: 16 }]}>
            Settings & Privacy
          </Text>

          {/* Appearance Theme Toggle */}
          <AppCard style={styles.card}>
            <Text style={[typography.subtitle, { color: colors.textPrimary, marginBottom: 12 }]}>
              Appearance
            </Text>

            <View style={styles.settingRow}>
              <View style={{ flexDirection: 'row', alignItems: 'center', flex: 1, marginRight: 12 }}>
                <View style={[styles.iconBadge, { backgroundColor: colors.primaryLight }]}>
                  <Ionicons name={isDark ? 'moon' : 'sunny'} size={18} color={colors.primary} />
                </View>
                <View style={{ flex: 1, marginLeft: 12 }}>
                  <Text style={[typography.body, { color: colors.textPrimary }]}>
                    {isDark ? 'Dark Rose Theme' : 'Warm Light Theme'}
                  </Text>
                  <Text style={[typography.caption, { color: colors.textSecondary, marginTop: 2 }]}>
                    Switch between Dark Mode and Light Mode
                  </Text>
                </View>
              </View>
              <Switch
                value={isDark}
                onValueChange={toggleTheme}
                trackColor={{ false: colors.border, true: colors.primary }}
                thumbColor="#FFFFFF"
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
                  Blur precise household coordinates on public feeds.
                </Text>
              </View>
              <Switch
                value={fuzzedLocationOnly}
                onValueChange={handleToggleFuzzing}
                trackColor={{ false: colors.border, true: colors.primary }}
              />
            </View>

            <View style={[styles.divider, { backgroundColor: colors.divider }]} />

            <View style={styles.settingRow}>
              <View style={{ flex: 1, marginRight: 12 }}>
                <Text style={[typography.body, { color: colors.textPrimary }]}>
                  Emergency & Report Notifications
                </Text>
                <Text style={[typography.caption, { color: colors.textSecondary, marginTop: 2 }]}>
                  Show real-time alerts for SOS, report actions & bulletins.
                </Text>
              </View>
              <Switch
                value={notificationsEnabled}
                onValueChange={handleToggleNotifications}
                trackColor={{ false: colors.border, true: colors.primary }}
                thumbColor="#FFFFFF"
              />
            </View>

            <View style={[styles.divider, { backgroundColor: colors.divider }]} />

            <View style={styles.settingRow}>
              <View style={{ flex: 1, marginRight: 12 }}>
                <Text style={[typography.body, { color: colors.textPrimary }]}>
                  Volunteer Safety Alerts
                </Text>
                <Text style={[typography.caption, { color: colors.textSecondary, marginTop: 2 }]}>
                  Receive alerts when a neighbor nearby needs assistance.
                </Text>
              </View>
              <Switch
                value={volunteerOptIn}
                onValueChange={handleToggleVolunteer}
                trackColor={{ false: colors.border, true: colors.secondary }}
              />
            </View>

            <View style={[styles.divider, { backgroundColor: colors.divider }]} />

            <TouchableOpacity onPress={explainLocation} activeOpacity={0.75} style={styles.infoRow}>
              <Ionicons name="information-circle-outline" size={18} color={colors.primary} style={{ marginRight: 6 }} />
              <Text style={[typography.caption, { color: colors.primary, fontWeight: '700' }]}>
                Tap to read full Location Privacy Policy
              </Text>
            </TouchableOpacity>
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

          {/* Legal & Emergency Disclaimers */}
          <AppCard style={styles.card}>
            <Text style={[typography.subtitle, { color: colors.textPrimary, marginBottom: 8 }]}>
              Emergency Disclaimer
            </Text>
            <Text style={[typography.bodySmall, { color: colors.textSecondary, lineHeight: 18 }]}>
              SafeCircle is a peer-to-peer hyperlocal community mutual-aid system. It is not a replacement for official police or medical emergency helplines. In any critical emergency, always dial 112 directly.
            </Text>
            <Text style={[typography.caption, { color: colors.textMuted, marginTop: 10 }]}>
              SafeCircle v1.0.0
            </Text>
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
  container: { flex: 1 },
  card: { marginBottom: 12 },
  settingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 4
  },
  iconBadge: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center'
  },
  divider: {
    height: 1,
    marginVertical: 12
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 4
  }
});

export default SettingsScreen;
