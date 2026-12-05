import React, { useEffect, useState, useCallback } from 'react';
import {
  StyleSheet,
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  Image,
  Linking,
  Alert
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { useSelector, useDispatch } from 'react-redux';
import { useTheme } from '../../theme/ThemeContext.js';
import { AppBackground } from '../../components/AppBackground.js';
import { locationService } from '../../services/locationService.js';
import { mapApi } from '../../services/mapApi.js';
import { setLiveGpsLocation } from '../../redux/slices/localitySlice.js';
import { setLocationSharing } from '../../redux/slices/sosSlice.js';
import { fetchNotices } from '../../redux/slices/notificationsSlice.js';
import { fetchReports } from '../../redux/slices/reportsSlice.js';

const HERO_ILLUSTRATION = require('../../../assets/images/hero-safety.jpg');

export const HomeScreen = ({ navigation }) => {
  const { colors, typography } = useTheme();
  const dispatch = useDispatch();

  const user = useSelector((state) => state.auth.user);
  const selectedLocality =
    useSelector((state) => state.locality.selectedLocality) ||
    useSelector((state) => state.locality.currentLocality) ||
    user?.locality;
  const liveGpsLocation = useSelector((state) => state.locality.liveGpsLocation);
  const isSharingLocation = useSelector((state) => state.sos.isSharingLocation) || false;
  const { notices } = useSelector((state) => state.notifications);
  const { reports } = useSelector((state) => state.reports);

  const [detectingGps, setDetectingGps] = useState(false);
  const [togglingShare, setTogglingShare] = useState(false);

  const handleDetectGps = useCallback(async () => {
    try {
      setDetectingGps(true);
      const pos = await locationService.getCurrentPosition({ allowIpFallback: true });
      dispatch(setLiveGpsLocation(pos));
    } catch (e) {
      // Silently handle when permission not granted yet
    } finally {
      setDetectingGps(false);
    }
  }, [dispatch]);

  useEffect(() => {
    handleDetectGps();
    mapApi
      .getSharingStatus()
      .then((res) => dispatch(setLocationSharing(!!res?.isEnabled)))
      .catch(() => {});

    const locId = user?.locality?._id || user?.locality || selectedLocality?._id;
    if (locId && locId !== 'real_gps_loc') {
      dispatch(fetchNotices({ locality: locId }));
      dispatch(fetchReports({ locality: locId }));
    }
  }, [user, selectedLocality?._id, dispatch, handleDetectGps]);

  const handleToggleLocationShare = async () => {
    if (togglingShare) return;
    setTogglingShare(true);
    try {
      if (isSharingLocation) {
        await mapApi.revokeLocation();
        dispatch(setLocationSharing(false));
      } else {
        const pos = liveGpsLocation?.latitude
          ? liveGpsLocation
          : await locationService.getCurrentPosition({ allowIpFallback: true });
        await mapApi.shareLocation(pos.latitude, pos.longitude, 15);
        dispatch(setLocationSharing(true));
        dispatch(setLiveGpsLocation(pos));
      }
    } catch (err) {
      Alert.alert('Location Sharing', err?.message || 'Unable to toggle location sharing right now.');
    } finally {
      setTogglingShare(false);
    }
  };

  const handleCall112 = async () => {
    try {
      const supported = await Linking.canOpenURL('tel:112');
      if (supported) {
        await Linking.openURL('tel:112');
      } else {
        Alert.alert('Emergency Dialer', 'Please dial 112 directly from your phone dialer.');
      }
    } catch (e) {
      Alert.alert('Emergency Dialer', 'Please dial 112 directly from your phone dialer.');
    }
  };

  const localityLabel =
    liveGpsLocation?.localityName || selectedLocality?.name || 'Detect or Select Locality';

  const featureRows = [
    {
      id: 'map',
      icon: 'shield-checkmark',
      title: 'Live Safety Map & Police',
      subtitle: 'Police stations, hospitals & 500m perimeter',
      onPress: () => navigation.navigate('NearbyMap')
    },
    {
      id: 'report',
      icon: 'megaphone',
      title: 'Report Safety Hazard',
      subtitle:
        reports?.length > 0
          ? `${reports.length} local reports logged in your area`
          : 'Log street hazards, dark alleys or threats',
      onPress: () => navigation.navigate('ReportIncident')
    },
    {
      id: 'aid',
      icon: 'people',
      title: 'Community Mutual Aid',
      subtitle: 'Request or offer neighbor accompaniment',
      onPress: () => navigation.navigate('HelpRequests')
    },
    {
      id: 'chat',
      icon: 'chatbubbles',
      title: 'Ward Chat & Safety Notices',
      subtitle:
        notices?.length > 0
          ? `${notices.length} active safety notice(s) in your area`
          : 'Connect directly with verified neighbors',
      onPress: () => navigation.navigate('CommunityTab')
    }
  ];

  return (
    <AppBackground>
      <SafeAreaView edges={['top']} style={styles.container}>
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.scrollContent}
        >
          {/* Top Brand Header */}
          <View style={styles.brandHeader}>
            <View style={styles.brandLeft}>
              <LinearGradient
                colors={colors.gradientPrimary || ['#7C3AED', '#DB2777']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.shieldBadge}
              >
                <MaterialCommunityIcons name="shield-account" size={24} color="#FFFFFF" />
              </LinearGradient>
              <View style={{ marginLeft: 10, flex: 1 }}>
                <View style={styles.wordmarkRow}>
                  <Text style={[styles.wordmarkDark, { color: colors.textPrimary }]}>Safe</Text>
                  <Text style={[styles.wordmarkAccent, { color: colors.secondary }]}>Circle</Text>
                </View>
                <Text style={[styles.tagline, { color: colors.textSecondary }]}>
                  Safe Today, Strong Tomorrow
                </Text>
              </View>
            </View>

            <TouchableOpacity
              onPress={() => navigation.navigate('CommunityTab', { screen: 'NoticeBoard' })}
              style={[styles.bellBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
              accessibilityLabel="Safety notices and alerts"
            >
              <Ionicons name="notifications" size={20} color={colors.secondary} />
              {notices?.length > 0 && (
                <View style={[styles.bellDot, { backgroundColor: colors.emergency }]} />
              )}
            </TouchableOpacity>
          </View>

        {/* Subtle Locality Bar */}
        <TouchableOpacity
          onPress={() => navigation.navigate('LocalitySelect')}
          style={[styles.localityChipRow, { backgroundColor: colors.surface, borderColor: colors.border }]}
          activeOpacity={0.75}
        >
          <Ionicons name="location" size={16} color={colors.primary} />
          <Text
            style={[typography.bodySmall, { color: colors.textPrimary, fontWeight: '600', flex: 1, marginLeft: 6 }]}
            numberOfLines={1}
          >
            {localityLabel}
          </Text>
          <Text style={[typography.caption, { color: colors.primary, fontWeight: '700' }]}>
            {detectingGps ? 'Locating...' : 'Change ▾'}
          </Text>
        </TouchableOpacity>

        {/* Hero Priority Card (SafeHer Inspired) */}
        <View
          style={[
            styles.heroCard,
            { backgroundColor: colors.primaryLight, borderColor: colors.border }
          ]}
        >
          <View style={styles.heroLeft}>
            <Text style={[styles.heroTitle, { color: colors.textPrimary }]}>
              Your Safety{'\n'}Our{' '}
              <Text style={{ color: colors.primary }}>Priority</Text>
            </Text>
            <View style={styles.heroSubRow}>
              <Text style={[styles.heroSub, { color: colors.textSecondary }]}>
                You are never alone.
              </Text>
              <Ionicons name="heart-outline" size={16} color={colors.primary} style={{ marginLeft: 6 }} />
            </View>
          </View>

          <Image source={HERO_ILLUSTRATION} style={styles.heroImage} resizeMode="cover" />
        </View>

        {/* Centerpiece Circular SOS Trigger + Signal Arcs */}
        <View style={styles.sosCenterSection}>
          <View style={styles.sosStageRow}>
            {/* Left Signal Waves */}
            <View style={styles.waveGroupLeft}>
              <View
                style={[
                  styles.waveArc,
                  styles.waveSmall,
                  {
                    borderColor: colors.primary + '55',
                    borderRightColor: 'transparent',
                    borderTopColor: 'transparent',
                    borderBottomColor: 'transparent'
                  }
                ]}
              />
              <View
                style={[
                  styles.waveArc,
                  styles.waveMed,
                  {
                    borderColor: colors.primary + '38',
                    borderRightColor: 'transparent',
                    borderTopColor: 'transparent',
                    borderBottomColor: 'transparent'
                  }
                ]}
              />
            </View>

            {/* Glowing Ring + Crimson Gradient SOS Button */}
            <View style={[styles.sosOuterHalo, { backgroundColor: colors.emergency + '22' }]}>
              <TouchableOpacity
                activeOpacity={0.85}
                onPress={() => navigation.navigate('SOSTab')}
                accessibilityLabel="Activate Emergency SOS"
              >
                <LinearGradient
                  colors={colors.gradientDanger || ['#F43F5E', '#BE123C']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={styles.sosMainCircle}
                >
                  <MaterialCommunityIcons name="alarm-light-outline" size={38} color="#FFFFFF" />
                  <Text style={styles.sosCircleTitle}>SOS</Text>
                  <Text style={styles.sosCircleSub}>Tap for Emergency</Text>
                </LinearGradient>
              </TouchableOpacity>
            </View>

            {/* Right Signal Waves */}
            <View style={styles.waveGroupRight}>
              <View
                style={[
                  styles.waveArc,
                  styles.waveSmall,
                  {
                    borderColor: colors.primary + '55',
                    borderLeftColor: 'transparent',
                    borderTopColor: 'transparent',
                    borderBottomColor: 'transparent'
                  }
                ]}
              />
              <View
                style={[
                  styles.waveArc,
                  styles.waveMed,
                  {
                    borderColor: colors.primary + '38',
                    borderLeftColor: 'transparent',
                    borderTopColor: 'transparent',
                    borderBottomColor: 'transparent'
                  }
                ]}
              />
            </View>
          </View>

          {/* Live Location Sharing Status Pill */}
          <TouchableOpacity
            onPress={handleToggleLocationShare}
            activeOpacity={0.8}
            style={[
              styles.sharingStatusPill,
              {
                backgroundColor: isSharingLocation ? colors.successBg : colors.surface,
                borderColor: isSharingLocation ? colors.success : colors.border
              }
            ]}
          >
            <Ionicons
              name="location"
              size={15}
              color={isSharingLocation ? colors.success : colors.primary}
            />
            <Text
              style={[
                styles.sharingStatusText,
                { color: isSharingLocation ? colors.success : colors.textPrimary }
              ]}
            >
              {togglingShare
                ? 'Updating GPS Sharing...'
                : `Live Location Sharing: ${isSharingLocation ? 'ON (15m)' : 'OFF'}`}
            </Text>
            <Ionicons name="chevron-forward" size={15} color={colors.textMuted} />
          </TouchableOpacity>
        </View>

        {/* 4-Column Quick Action Tiles */}
        <View style={styles.quickTilesRow}>
          <TouchableOpacity
            style={[styles.quickTile, { backgroundColor: colors.surfaceSecondary, borderColor: colors.border }]}
            onPress={handleToggleLocationShare}
            activeOpacity={0.8}
          >
            <Ionicons
              name={isSharingLocation ? 'radio' : 'location'}
              size={24}
              color={isSharingLocation ? colors.success : colors.primary}
            />
            <Text style={[styles.quickTileLabel, { color: colors.textPrimary }]} numberOfLines={2}>
              {isSharingLocation ? 'Sharing\nActive' : 'Share\nLocation'}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.quickTile, { backgroundColor: colors.surfaceSecondary, borderColor: colors.border }]}
            onPress={() => navigation.navigate('ProfileTab', { screen: 'TrustedContacts' })}
            activeOpacity={0.8}
          >
            <Ionicons name="people" size={24} color={colors.primary} />
            <Text style={[styles.quickTileLabel, { color: colors.textPrimary }]} numberOfLines={2}>
              Trusted{'\n'}Contacts
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.quickTile, { backgroundColor: colors.surfaceSecondary, borderColor: colors.border }]}
            onPress={() => navigation.navigate('NearbyMap')}
            activeOpacity={0.8}
          >
            <Ionicons name="map" size={24} color={colors.primary} />
            <Text style={[styles.quickTileLabel, { color: colors.textPrimary }]} numberOfLines={2}>
              Safety{'\n'}Map
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.quickTile, { backgroundColor: colors.surfaceSecondary, borderColor: colors.border }]}
            onPress={handleCall112}
            activeOpacity={0.8}
          >
            <Ionicons name="call" size={24} color={colors.emergency} />
            <Text style={[styles.quickTileLabel, { color: colors.textPrimary }]} numberOfLines={2}>
              Call 112{'\n'}Helpline
            </Text>
          </TouchableOpacity>
        </View>

        {/* Safety Features List */}
        <View style={styles.sectionHeader}>
          <Text style={[typography.h3, { color: colors.textPrimary }]}>Safety Features</Text>
          <TouchableOpacity
            onPress={() => navigation.navigate('NearbyMap')}
            style={{ flexDirection: 'row', alignItems: 'center' }}
          >
            <Text style={[typography.bodySmall, { color: colors.primary, fontWeight: '700' }]}>
              View Map
            </Text>
            <Ionicons name="arrow-forward" size={14} color={colors.primary} style={{ marginLeft: 4 }} />
          </TouchableOpacity>
        </View>

        <View style={styles.featuresList}>
          {featureRows.map((item) => (
            <TouchableOpacity
              key={item.id}
              activeOpacity={0.78}
              onPress={item.onPress}
              style={[
                styles.featureRowCard,
                { backgroundColor: colors.surface, borderColor: colors.border }
              ]}
            >
              <View style={[styles.featureIconCircle, { backgroundColor: colors.primaryLight }]}>
                <Ionicons name={item.icon} size={20} color={colors.primary} />
              </View>
              <View style={{ flex: 1, marginLeft: 12 }}>
                <Text style={[typography.subtitle, { color: colors.textPrimary, fontSize: 15 }]}>
                  {item.title}
                </Text>
                <Text style={[typography.caption, { color: colors.textSecondary, marginTop: 2 }]} numberOfLines={1}>
                  {item.subtitle}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
            </TouchableOpacity>
          ))}
        </View>

        {/* Bottom Mission Banner */}
        <View
          style={[
            styles.missionCard,
            { backgroundColor: colors.primaryLight, borderColor: colors.border }
          ]}
        >
          <View style={[styles.missionShieldCircle, { backgroundColor: colors.primary }]}>
            <Ionicons name="shield-checkmark" size={18} color="#FFFFFF" />
          </View>
          <View style={{ flex: 1, marginLeft: 12 }}>
            <Text style={[typography.subtitle, { color: colors.textPrimary, fontSize: 14 }]}>
              Your safety is our mission
            </Text>
            <Text style={[typography.caption, { color: colors.textSecondary, marginTop: 1 }]}>
              Stay alert. Stay connected with your SafeCircle.
            </Text>
          </View>
          <Ionicons name="location" size={22} color={colors.primary} />
        </View>
      </ScrollView>
    </SafeAreaView>
    </AppBackground>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 28
  },
  brandHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10
  },
  brandLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1
  },
  shieldBadge: {
    width: 42,
    height: 42,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#A41D3D',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.25,
    shadowRadius: 5,
    elevation: 4
  },
  wordmarkRow: {
    flexDirection: 'row',
    alignItems: 'baseline'
  },
  wordmarkDark: {
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: -0.4
  },
  wordmarkAccent: {
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: -0.4
  },
  tagline: {
    fontSize: 11.5,
    fontWeight: '500',
    marginTop: 1
  },
  bellBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative'
  },
  bellDot: {
    position: 'absolute',
    top: 8,
    right: 9,
    width: 8,
    height: 8,
    borderRadius: 4
  },
  localityChipRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 12
  },
  heroCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 18,
    borderWidth: 1,
    paddingLeft: 18,
    paddingVertical: 14,
    paddingRight: 10,
    marginBottom: 16,
    overflow: 'hidden'
  },
  heroLeft: {
    flex: 1,
    paddingRight: 8
  },
  heroTitle: {
    fontSize: 23,
    fontWeight: '800',
    lineHeight: 29
  },
  heroSubRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 8
  },
  heroSub: {
    fontSize: 13,
    fontWeight: '500'
  },
  heroImage: {
    width: 112,
    height: 112,
    borderRadius: 14
  },
  sosCenterSection: {
    alignItems: 'center',
    marginBottom: 18
  },
  sosStageRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center'
  },
  waveGroupLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    marginRight: 8
  },
  waveGroupRight: {
    flexDirection: 'row',
    alignItems: 'center',
    marginLeft: 8
  },
  waveArc: {
    borderWidth: 3,
    borderRadius: 40
  },
  waveSmall: {
    width: 18,
    height: 46
  },
  waveMed: {
    width: 24,
    height: 68,
    marginLeft: -8
  },
  sosOuterHalo: {
    width: 168,
    height: 168,
    borderRadius: 84,
    alignItems: 'center',
    justifyContent: 'center'
  },
  sosMainCircle: {
    width: 142,
    height: 142,
    borderRadius: 71,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 4,
    borderColor: '#FFFFFF',
    shadowColor: '#A41D3D',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.35,
    shadowRadius: 12,
    elevation: 8
  },
  sosCircleTitle: {
    color: '#FFFFFF',
    fontSize: 28,
    fontWeight: '900',
    letterSpacing: 1,
    marginTop: 2
  },
  sosCircleSub: {
    color: '#FFE4EA',
    fontSize: 11,
    fontWeight: '600',
    marginTop: 1
  },
  sharingStatusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1,
    marginTop: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 3,
    elevation: 1
  },
  sharingStatusText: {
    fontSize: 12.5,
    fontWeight: '700',
    marginHorizontal: 6
  },
  quickTilesRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 18
  },
  quickTile: {
    flex: 1,
    paddingVertical: 14,
    paddingHorizontal: 6,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center'
  },
  quickTileLabel: {
    fontSize: 11.5,
    fontWeight: '600',
    textAlign: 'center',
    marginTop: 6,
    lineHeight: 15
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10
  },
  featuresList: {
    gap: 8,
    marginBottom: 14
  },
  featureRowCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: 14,
    borderWidth: 1
  },
  featureIconCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center'
  },
  missionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
    borderRadius: 16,
    borderWidth: 1
  },
  missionShieldCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center'
  }
});

export default HomeScreen;
