import React, { useEffect } from 'react';
import { StyleSheet, View, Text } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useDispatch } from 'react-redux';
import { useTheme } from '../../theme/ThemeContext.js';
import { AppBackground } from '../../components/AppBackground.js';
import { fetchCurrentUser } from '../../redux/slices/authSlice.js';

export const SplashScreen = ({ navigation }) => {
  const { colors, typography } = useTheme();
  const dispatch = useDispatch();

  useEffect(() => {
    const initAuth = async () => {
      try {
        const action = await dispatch(fetchCurrentUser());
        if (fetchCurrentUser.fulfilled.match(action)) {
          return;
        }
      } catch (e) {
        // Fallback to onboarding
      }

      const timer = setTimeout(() => {
        navigation.replace('Onboarding');
      }, 1400);
      return () => clearTimeout(timer);
    };

    initAuth();
  }, [navigation, dispatch]);

  return (
    <AppBackground>
      <View style={styles.container}>
        <LinearGradient
          colors={colors.gradientPrimary || ['#7C3AED', '#DB2777']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.logoRing}
        >
          <Ionicons name="shield-checkmark" size={48} color="#FFFFFF" />
        </LinearGradient>

        <Text style={[typography.h1, { color: colors.textPrimary, marginTop: 18, fontSize: 32 }]}>
          SafeCircle
        </Text>
        <Text style={[typography.subtitle, { color: colors.textSecondary, marginTop: 6 }]}>
          Safe Today, Strong Tomorrow
        </Text>

        <View style={[styles.footerBadge, { borderColor: colors.border, backgroundColor: colors.surface }]}>
          <Ionicons name="lock-closed" size={13} color={colors.secondary} style={{ marginRight: 6 }} />
          <Text style={[typography.caption, { color: colors.textSecondary }]}>
            Privacy-First Hyperlocal Safety
          </Text>
        </View>
      </View>
    </AppBackground>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24
  },
  logoRing: {
    width: 96,
    height: 96,
    borderRadius: 30,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#8B5CF6',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.45,
    shadowRadius: 18,
    elevation: 8
  },
  footerBadge: {
    position: 'absolute',
    bottom: 42,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1
  }
});

export default SplashScreen;
