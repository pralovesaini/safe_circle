import React, { useState } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StyleSheet, View, Text, TouchableOpacity } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../theme/ThemeContext.js';
import { AppBackground } from '../../components/AppBackground.js';
import { AppButton } from '../../components/AppButton.js';

const slides = [
  {
    icon: 'location',
    badge: 'Hyperlocal Network',
    title: 'Hyperlocal Safety Circles',
    desc: 'Connect with verified neighbors in your locality. Report hazards, poor lighting, and local alerts with privacy-first fuzzing.'
  },
  {
    icon: 'people',
    badge: 'Mutual Aid',
    title: 'Consent-Based Companions',
    desc: 'Request walking accompaniment or coordinate safe travel with trusted peers. Location is shared only with explicit consent.'
  },
  {
    icon: 'alert-circle',
    badge: 'Instant Response',
    title: '1-Tap Emergency SOS',
    desc: 'Instant dispatch to your trusted contacts and community responders, backed by direct 112 emergency dialing.'
  }
];

export const OnboardingScreen = ({ navigation }) => {
  const { colors, typography } = useTheme();
  const [currentSlide, setCurrentSlide] = useState(0);

  const handleNext = () => {
    if (currentSlide < slides.length - 1) {
      setCurrentSlide((c) => c + 1);
    } else {
      navigation.replace('Login');
    }
  };

  const slide = slides[currentSlide];

  return (
    <AppBackground>
      <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
        <View style={styles.content}>
          {/* Top Bar */}
          <View style={styles.topRow}>
            <View style={styles.brandRow}>
              <LinearGradient
                colors={colors.gradientPrimary || ['#7C3AED', '#DB2777']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.miniShield}
              >
                <Ionicons name="shield-checkmark" size={18} color="#FFFFFF" />
              </LinearGradient>
              <Text style={[styles.brandName, { color: colors.textPrimary }]}>SafeCircle</Text>
            </View>

            <TouchableOpacity
              onPress={() => navigation.replace('Login')}
              style={[styles.skipPill, { borderColor: colors.border, backgroundColor: colors.surface }]}
              activeOpacity={0.8}
            >
              <Text style={{ color: colors.textSecondary, fontSize: 13, fontWeight: '600' }}>Skip</Text>
            </TouchableOpacity>
          </View>

          {/* Center Frosted Glass Slide Card */}
          <View style={styles.cardWrapper}>
            <View
              style={[
                styles.card,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.border
                }
              ]}
            >
              <LinearGradient
                colors={colors.gradientPrimary || ['#7C3AED', '#DB2777']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.iconMedallion}
              >
                <Ionicons name={slide.icon} size={42} color="#FFFFFF" />
              </LinearGradient>

              <View style={[styles.pillBadge, { backgroundColor: colors.primaryLight, borderColor: colors.border }]}>
                <Text style={[styles.pillBadgeText, { color: colors.secondary }]}>{slide.badge}</Text>
              </View>

              <Text style={[typography.h2, { color: colors.textPrimary, marginTop: 14, textAlign: 'center' }]}>
                {slide.title}
              </Text>
              <Text
                style={[
                  typography.body,
                  { color: colors.textSecondary, marginTop: 10, textAlign: 'center', lineHeight: 22 }
                ]}
              >
                {slide.desc}
              </Text>
            </View>
          </View>

          {/* Bottom Indicators + CTA */}
          <View style={styles.bottomSection}>
            <View style={styles.indicatorRow}>
              {slides.map((_, i) => (
                <View
                  key={i}
                  style={[
                    styles.dot,
                    {
                      backgroundColor: i === currentSlide ? colors.secondary : colors.border,
                      width: i === currentSlide ? 26 : 8
                    }
                  ]}
                />
              ))}
            </View>

            <AppButton
              title={currentSlide === slides.length - 1 ? 'Get Started' : 'Continue'}
              size="lg"
              onPress={handleNext}
              icon={
                <Ionicons
                  name={currentSlide === slides.length - 1 ? 'arrow-forward-circle' : 'chevron-forward'}
                  size={18}
                  color="#FFFFFF"
                />
              }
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
    paddingHorizontal: 22,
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
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10
  },
  brandName: {
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: -0.3
  },
  skipPill: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 16,
    borderWidth: 1
  },
  cardWrapper: {
    flex: 1,
    justifyContent: 'center'
  },
  card: {
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 26,
    paddingHorizontal: 24,
    paddingVertical: 34,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.35,
    shadowRadius: 20,
    elevation: 6
  },
  iconMedallion: {
    width: 86,
    height: 86,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#8B5CF6',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.45,
    shadowRadius: 14,
    elevation: 6
  },
  pillBadge: {
    marginTop: 18,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 14,
    borderWidth: 1
  },
  pillBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.6,
    textTransform: 'uppercase'
  },
  bottomSection: {
    marginBottom: 8
  },
  indicatorRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 20
  },
  dot: {
    height: 8,
    borderRadius: 4,
    marginHorizontal: 4
  }
});

export default OnboardingScreen;
