import React, { useEffect } from 'react';
import { StyleSheet, View, Text, Image } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useDispatch } from 'react-redux';
import { useTheme } from '../../theme/ThemeContext.js';
import { AppBackground } from '../../components/AppBackground.js';
import { fetchCurrentUser } from '../../redux/slices/authSlice.js';
import secureStorage from '../../services/secureStorage.js';
import { STORAGE_KEYS } from '../../constants';

export const SplashScreen = ({ navigation }) => {
  const { colors, typography } = useTheme();
  const dispatch = useDispatch();

  useEffect(() => {
    let active = true;
    const initAuth = async () => {
      try {
        const savedToken = await secureStorage.getItem(STORAGE_KEYS.AUTH_TOKEN);
        if (!savedToken) {
          if (active) navigation.replace('Onboarding');
          return;
        }
        const action = await dispatch(fetchCurrentUser());
        if (fetchCurrentUser.fulfilled.match(action)) {
          return;
        }
      } catch (e) {
        // Fallback to onboarding
      }

      if (active) {
        navigation.replace('Onboarding');
      }
    };

    initAuth();
    return () => {
      active = false;
    };
  }, [navigation, dispatch]);

  return (
    <AppBackground>
      <View style={styles.container}>
        <View style={[styles.logoRing, { backgroundColor: '#FFFFFF', borderColor: colors.border, borderWidth: 1 }]}>
          <Image
            source={require('../../../assets/images/safecircle-logo.png')}
            style={{ width: 120, height: 120, borderRadius: 24 }}
            resizeMode="contain"
          />
        </View>

        <Text style={[typography.h1, { color: colors.textPrimary, marginTop: 18, fontSize: 30 }]}>
          SafeCircle
        </Text>
        <Text style={[typography.subtitle, { color: colors.textSecondary, marginTop: 6 }]}>
          Safe Women. Stronger Society.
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
    width: 136,
    height: 136,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#CA2851',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.16,
    shadowRadius: 16,
    elevation: 6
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
