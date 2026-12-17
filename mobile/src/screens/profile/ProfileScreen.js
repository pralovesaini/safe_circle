import React, { useCallback } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import {
  StyleSheet,
  View,
  Text,
  ScrollView,
  TouchableOpacity
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../theme/ThemeContext.js';
import { AppBackground } from '../../components/AppBackground.js';
import { AppCard } from '../../components/AppCard.js';
import { AppButton } from '../../components/AppButton.js';
import { useSelector, useDispatch } from 'react-redux';
import { logoutUser, refreshUserProfile } from '../../redux/slices/authSlice.js';

export const ProfileScreen = ({ navigation }) => {
  const { colors, typography, spacing } = useTheme();
  const dispatch = useDispatch();
  const user = useSelector((state) => state.auth.user);
  const selectedLocality = useSelector(
    (state) => state.locality.selectedLocality || state.locality.currentLocality || state.auth.user?.locality
  );

  useFocusEffect(
    useCallback(() => {
      dispatch(refreshUserProfile());
    }, [dispatch])
  );

  const handleLogout = () => {
    dispatch(logoutUser());
  };

  return (
    <AppBackground>
      <SafeAreaView style={styles.container} edges={['bottom']}>
        <ScrollView contentContainerStyle={{ padding: spacing.base, paddingBottom: 32 }}>
          {/* Cosmic Gradient Citizen Identity Card */}
          <LinearGradient
            colors={colors.gradientPrimary || ['#7C3AED', '#DB2777']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={[styles.heroUserCard, { borderColor: colors.border }]}
          >
            <View style={styles.userRow}>
              <View style={styles.avatarRing}>
                <Text style={{ color: '#FFFFFF', fontSize: 24, fontWeight: '800' }}>
                  {user?.fullName ? user.fullName[0].toUpperCase() : 'S'}
                </Text>
              </View>
              <View style={{ flex: 1, marginLeft: 16 }}>
                <Text style={[typography.h2, { color: '#FFFFFF' }]} numberOfLines={1}>
                  {user?.fullName || 'Citizen'}
                </Text>
                <Text style={[typography.bodySmall, { color: 'rgba(255,255,255,0.86)', marginTop: 2 }]} numberOfLines={1}>
                  {user?.email || ''}
                </Text>
                <View style={styles.verifiedBadge}>
                  <Ionicons
                    name={
                      user?.verificationStatus === 'VERIFIED'
                        ? 'checkmark-circle'
                        : user?.verificationStatus === 'PENDING'
                        ? 'time'
                        : 'shield-outline'
                    }
                    size={13}
                    color={
                      user?.verificationStatus === 'VERIFIED'
                        ? '#34D399'
                        : user?.verificationStatus === 'PENDING'
                        ? '#FFE3B3'
                        : '#FFB173'
                    }
                    style={{ marginRight: 5 }}
                  />
                  <Text style={styles.verifiedText}>
                    {(user?.role || 'CITIZEN').replace('_', ' ')} • {user?.verificationStatus || 'UNVERIFIED'}
                  </Text>
                </View>
              </View>
            </View>
          </LinearGradient>

          {/* Community & Trust Split Metrics */}
          <View style={styles.splitRow}>
            <AppCard style={styles.splitCard}>
              <View style={styles.splitHeader}>
                <Ionicons name="location" size={16} color={colors.secondary} />
                <Text style={[styles.splitLabel, { color: colors.textMuted }]}>Community</Text>
              </View>
              <Text style={[typography.subtitle, { color: colors.textPrimary, marginTop: 4 }]} numberOfLines={2}>
                {selectedLocality?.name || 'Not selected'}
              </Text>
              <TouchableOpacity onPress={() => navigation.navigate('LocalitySelect')} style={{ marginTop: 6 }}>
                <Text style={{ color: colors.secondary, fontSize: 12, fontWeight: '700' }}>Change Locality →</Text>
              </TouchableOpacity>
            </AppCard>

            <TouchableOpacity
              style={{ flex: 1 }}
              activeOpacity={0.8}
              onPress={() => navigation.navigate('VideoKyc')}
            >
              <AppCard style={styles.splitCard}>
                <View style={styles.splitHeader}>
                  <Ionicons name="shield-checkmark" size={16} color={user?.verificationStatus === 'VERIFIED' ? colors.success : colors.primary} />
                  <Text style={[styles.splitLabel, { color: colors.textMuted }]}>Status</Text>
                </View>
                <Text
                  style={[
                    styles.trustValue,
                    {
                      color:
                        user?.verificationStatus === 'VERIFIED'
                          ? colors.success
                          : user?.verificationStatus === 'PENDING'
                          ? colors.warning
                          : colors.primary,
                      fontSize: 17
                    }
                  ]}
                >
                  {user?.verificationStatus === 'VERIFIED'
                    ? 'Verified'
                    : user?.verificationStatus === 'PENDING'
                    ? 'KYC Pending'
                    : 'Verify KYC'}
                </Text>
                <Text style={[typography.caption, { color: colors.textSecondary, marginTop: 2 }]}>
                  {user?.verificationStatus === 'VERIFIED'
                    ? 'Police Verified'
                    : user?.verificationStatus === 'PENDING'
                    ? 'Under Police Review'
                    : 'Tap for Video KYC'}
                </Text>
              </AppCard>
            </TouchableOpacity>
          </View>

          {/* Menu Navigation */}
          <Text style={[typography.subtitle, { color: colors.textSecondary, marginTop: 12, marginBottom: 6 }]}>
            Account & Safety Preferences
          </Text>

          <AppCard style={styles.menuCard}>
            <TouchableOpacity
              style={styles.menuItem}
              onPress={() => navigation.navigate('VideoKyc')}
              activeOpacity={0.75}
            >
              <View style={[styles.menuIconWrap, { backgroundColor: colors.primaryLight }]}>
                <Ionicons name="videocam" size={19} color={colors.primary} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[typography.subtitle, { color: colors.textPrimary }]}>
                  Police Video KYC Verification
                </Text>
                <Text style={[typography.caption, { color: colors.textSecondary, marginTop: 2 }]}>
                  {user?.verificationStatus === 'VERIFIED'
                    ? 'Identity verified by Police Portal ✓'
                    : user?.verificationStatus === 'PENDING'
                    ? 'Video submitted — awaiting Police approval'
                    : 'Record ID video for Police verification'}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
            </TouchableOpacity>

            <View style={[styles.divider, { backgroundColor: colors.divider }]} />

            <TouchableOpacity
              style={styles.menuItem}
              onPress={() => navigation.navigate('TrustedContacts')}
              activeOpacity={0.75}
            >
              <View style={[styles.menuIconWrap, { backgroundColor: colors.primaryLight }]}>
                <Ionicons name="people" size={19} color={colors.secondary} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[typography.subtitle, { color: colors.textPrimary }]}>
                  Emergency Trusted Contacts
                </Text>
                <Text style={[typography.caption, { color: colors.textSecondary, marginTop: 2 }]}>
                  Up to 5 family/friends alerted during SOS
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
            </TouchableOpacity>

            <View style={[styles.divider, { backgroundColor: colors.divider }]} />

            <TouchableOpacity
              style={styles.menuItem}
              onPress={() => navigation.navigate('Settings')}
              activeOpacity={0.75}
            >
              <View style={[styles.menuIconWrap, { backgroundColor: colors.primaryLight }]}>
                <Ionicons name="settings-sharp" size={19} color={colors.primary} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[typography.subtitle, { color: colors.textPrimary }]}>
                  Settings & Privacy Controls
                </Text>
                <Text style={[typography.caption, { color: colors.textSecondary, marginTop: 2 }]}>
                  Dark mode, permissions, location privacy
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
            </TouchableOpacity>
          </AppCard>

          {/* Logout Gradient Button */}
          <AppButton
            title="Sign Out"
            variant="danger"
            size="lg"
            onPress={handleLogout}
            style={{ marginTop: 20 }}
            icon={<Ionicons name="log-out-outline" size={19} color="#FFFFFF" />}
          />
        </ScrollView>
      </SafeAreaView>
    </AppBackground>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  heroUserCard: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 18,
    marginBottom: 10,
    shadowColor: '#8B5CF6',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.35,
    shadowRadius: 14,
    elevation: 6
  },
  userRow: {
    flexDirection: 'row',
    alignItems: 'center'
  },
  avatarRing: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: 'rgba(255, 255, 255, 0.22)',
    borderWidth: 2,
    borderColor: 'rgba(255, 255, 255, 0.5)',
    alignItems: 'center',
    justifyContent: 'center'
  },
  verifiedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(10, 6, 22, 0.42)',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 10,
    marginTop: 8
  },
  verifiedText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700'
  },
  splitRow: {
    flexDirection: 'row',
    gap: 10
  },
  splitCard: {
    flex: 1,
    padding: 14
  },
  splitHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6
  },
  splitLabel: {
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase'
  },
  trustValue: {
    fontSize: 22,
    fontWeight: '800',
    marginTop: 4
  },
  divider: {
    height: 1,
    marginHorizontal: 16
  },
  menuCard: {
    padding: 0,
    overflow: 'hidden'
  },
  menuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16
  },
  menuIconWrap: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 14
  }
});

export default ProfileScreen;
