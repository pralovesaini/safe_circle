import React, { useState } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StyleSheet, View, Text, TouchableOpacity } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { useTheme } from '../../theme/ThemeContext.js';
import { AppBackground } from '../../components/AppBackground.js';
import { AppButton } from '../../components/AppButton.js';

const slides = [
  {
    type: 'orbs',
    title: 'Welcome to SafeCircle',
    desc: 'Let us connect you with verified neighbors and real-time emergency protection.'
  },
  {
    type: 'illustration',
    icon: 'radar',
    accentIcon: 'shield-check',
    title: 'Hyperlocal Safety Circles',
    desc: 'Connect with verified neighbors nearby. Report hazards, dark streets, and local alerts with privacy-first fuzzing.'
  },
  {
    type: 'illustration',
    icon: 'walk',
    accentIcon: 'account-group',
    title: 'Consent-Based Companions',
    desc: 'Request walking accompaniment or coordinate safe travel with trusted peers — shared only with your consent.'
  },
  {
    type: 'illustration',
    icon: 'alarm-light-outline',
    accentIcon: 'police-badge',
    title: 'Instant 1-Tap SOS & Dispatch',
    desc: 'Alert trusted contacts and live Police responders immediately, backed by direct 112 emergency dialing.'
  }
];

export const OnboardingScreen = ({ navigation }) => {
  const { isDark, colors, typography } = useTheme();
  const [currentSlide, setCurrentSlide] = useState(0);

  const handleNext = () => {
    if (currentSlide < slides.length - 1) {
      setCurrentSlide((c) => c + 1);
    } else {
      navigation.replace('Login');
    }
  };

  const slide = slides[currentSlide];
  const orbSurface = isDark ? colors.surfaceElevated || '#282126' : '#FFFFFF';
  const orbHalo = isDark ? 'rgba(255, 103, 102, 0.10)' : 'rgba(255, 103, 102, 0.08)';
  const blushBlob = isDark ? 'rgba(255, 103, 102, 0.14)' : '#FFF0EE';

  const renderVisual = () => {
    if (slide.type === 'orbs') {
      return (
        <View style={styles.orbCluster}>
          <View style={[styles.orbGlow, { backgroundColor: orbHalo }]} />
          <View style={[styles.orbCircle, styles.orbLg, { backgroundColor: orbSurface, borderColor: colors.border }]}>
            <LinearGradient
              colors={colors.gradientPrimary || ['#CA2851', '#FF6766']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.orbCenterBadge}
            >
              <Ionicons name="shield-checkmark" size={32} color="#FFFFFF" />
            </LinearGradient>
          </View>
          <View style={[styles.orbCircle, styles.orbMd1, { backgroundColor: orbSurface, borderColor: colors.border }]} />
          <View style={[styles.orbCircle, styles.orbMd2, { backgroundColor: orbSurface, borderColor: colors.border }]} />
          <View style={[styles.orbCircle, styles.orbSm1, { backgroundColor: orbSurface, borderColor: colors.border }]} />
          <View style={[styles.orbCircle, styles.orbSm2, { backgroundColor: orbSurface, borderColor: colors.border }]} />
          <View style={[styles.orbCircle, styles.orbSm3, { backgroundColor: orbSurface, borderColor: colors.border }]} />
        </View>
      );
    }

    return (
      <View style={styles.artWrapper}>
        <View style={[styles.artBlobBack, { backgroundColor: blushBlob }]} />
        <View style={[styles.artBlobFront, { backgroundColor: isDark ? 'rgba(255,177,115,0.12)' : '#FFF5EB' }]} />
        <View style={[styles.artDeviceFrame, { backgroundColor: colors.surface, borderColor: colors.textPrimary }]}>
          <View style={[styles.artHeaderLine, { backgroundColor: colors.border }]} />
          <MaterialCommunityIcons name={slide.icon} size={46} color={colors.textPrimary} />
          <View style={[styles.artCoralDot, { backgroundColor: colors.secondary }]} />
        </View>
        <View style={[styles.artFloatingTag, { backgroundColor: colors.surface, borderColor: colors.textPrimary }]}>
          <MaterialCommunityIcons name={slide.accentIcon} size={20} color={colors.primary} />
        </View>
      </View>
    );
  };

  return (
    <AppBackground>
      <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
        <View style={styles.content}>
          {/* Minimalist Top Bar */}
          <View style={styles.topRow}>
            <View style={styles.brandRow}>
              <LinearGradient
                colors={colors.gradientPrimary || ['#CA2851', '#FF6766']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.miniShield}
              >
                <Ionicons name="shield-checkmark" size={16} color="#FFFFFF" />
              </LinearGradient>
              <Text style={[typography.subtitle, { color: colors.textPrimary, fontSize: 17 }]}>SafeCircle</Text>
            </View>

            <TouchableOpacity
              onPress={() => navigation.replace('Login')}
              style={[styles.skipBtn, { borderColor: colors.border, backgroundColor: colors.surface }]}
              activeOpacity={0.75}
            >
              <Text style={[typography.caption, { color: colors.textSecondary }]}>Skip</Text>
            </TouchableOpacity>
          </View>

          {/* Airy Center Stage */}
          <View style={styles.centerStage}>
            {renderVisual()}

            <Text style={[typography.h2, styles.slideTitle, { color: colors.textPrimary }]}>
              {slide.title}
            </Text>
            <Text style={[typography.body, styles.slideDesc, { color: colors.textSecondary }]}>
              {slide.desc}
            </Text>
          </View>

          {/* Bottom Pill Indicators + Sleek Marple CTA */}
          <View style={styles.bottomSection}>
            <View style={styles.indicatorRow}>
              {slides.map((_, i) => (
                <View
                  key={i}
                  style={[
                    styles.dot,
                    {
                      backgroundColor: i === currentSlide ? colors.secondary : colors.border,
                      width: i === currentSlide ? 22 : 6
                    }
                  ]}
                />
              ))}
            </View>

            <AppButton
              title={
                currentSlide === 0
                  ? 'SIGN IN / START'
                  : currentSlide === slides.length - 1
                  ? 'Get Started'
                  : 'Next'
              }
              size="lg"
              onPress={handleNext}
              style={currentSlide === 0 ? styles.wideBtn : styles.pillBtn}
            />
          </View>
        </View>
      </SafeAreaView>
    </AppBackground>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: {
    flex: 1,
    paddingHorizontal: 24,
    paddingVertical: 14,
    justifyContent: 'space-between'
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between'
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center'
  },
  miniShield: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 9
  },
  skipBtn: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 16,
    borderWidth: 1
  },
  centerStage: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8
  },
  orbCluster: {
    width: 270,
    height: 250,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 18
  },
  orbGlow: {
    position: 'absolute',
    width: 220,
    height: 220,
    borderRadius: 110
  },
  orbCircle: {
    position: 'absolute',
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.06,
    shadowRadius: 14,
    elevation: 3
  },
  orbLg: {
    width: 106,
    height: 106,
    borderRadius: 53
  },
  orbCenterBadge: {
    width: 66,
    height: 66,
    borderRadius: 33,
    alignItems: 'center',
    justifyContent: 'center'
  },
  orbMd1: { width: 64, height: 64, borderRadius: 32, top: 12, right: 26 },
  orbMd2: { width: 60, height: 60, borderRadius: 30, bottom: 16, left: 46 },
  orbSm1: { width: 46, height: 46, borderRadius: 23, top: 26, left: 26 },
  orbSm2: { width: 42, height: 42, borderRadius: 21, bottom: 32, right: 24 },
  orbSm3: { width: 34, height: 34, borderRadius: 17, top: 108, left: 10 },
  artWrapper: {
    width: 240,
    height: 220,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 22
  },
  artBlobBack: {
    position: 'absolute',
    width: 196,
    height: 170,
    borderRadius: 88,
    transform: [{ rotate: '-10deg' }]
  },
  artBlobFront: {
    position: 'absolute',
    width: 140,
    height: 120,
    borderRadius: 65,
    right: 16,
    bottom: 24
  },
  artDeviceFrame: {
    width: 118,
    height: 152,
    borderRadius: 18,
    borderWidth: 1.8,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14
  },
  artHeaderLine: {
    position: 'absolute',
    top: 12,
    width: 34,
    height: 3,
    borderRadius: 2
  },
  artCoralDot: {
    position: 'absolute',
    bottom: 10,
    width: 12,
    height: 12,
    borderRadius: 6
  },
  artFloatingTag: {
    position: 'absolute',
    right: 26,
    top: 34,
    width: 44,
    height: 44,
    borderRadius: 14,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 8,
    elevation: 3
  },
  slideTitle: {
    textAlign: 'center',
    fontSize: 22,
    lineHeight: 30,
    maxWidth: 280
  },
  slideDesc: {
    textAlign: 'center',
    marginTop: 10,
    lineHeight: 22,
    maxWidth: 295
  },
  bottomSection: {
    alignItems: 'center',
    marginBottom: 14
  },
  indicatorRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 22
  },
  dot: {
    height: 6,
    borderRadius: 3,
    marginHorizontal: 3.5
  },
  wideBtn: {
    width: '100%'
  },
  pillBtn: {
    width: 210,
    borderRadius: 26
  }
});

export default OnboardingScreen;
