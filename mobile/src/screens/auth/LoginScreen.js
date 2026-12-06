import React, { useState } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  StyleSheet,
  View,
  Text,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  TouchableOpacity
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useDispatch, useSelector } from 'react-redux';
import { useTheme } from '../../theme/ThemeContext.js';
import { AppBackground } from '../../components/AppBackground.js';
import { AppInput } from '../../components/AppInput.js';
import { AppButton } from '../../components/AppButton.js';
import { ErrorMessage } from '../../components/ErrorMessage.js';
import { Emergency112Bar } from '../../components/Emergency112Bar.js';
import { ServerConnectionModal } from '../../components/ServerConnectionModal.js';
import { getCurrentServerUrl } from '../../services/api.js';
import { loginUser } from '../../redux/slices/authSlice.js';

export const LoginScreen = ({ navigation }) => {
  const { colors, typography } = useTheme();
  const dispatch = useDispatch();
  const { isLoading, error: authError } = useSelector((state) => state.auth);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState({});
  const [localError, setLocalError] = useState('');
  const [serverModalVisible, setServerModalVisible] = useState(false);
  const [serverUrl, setServerUrl] = useState(getCurrentServerUrl());

  const validate = () => {
    const newErrors = {};
    if (!email.trim()) {
      newErrors.email = 'Email is required';
    } else if (!/^\S+@\S+\.\S+$/.test(email.trim())) {
      newErrors.email = 'Please enter a valid email address';
    }
    if (!password) {
      newErrors.password = 'Password is required';
    }
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleLogin = async () => {
    setLocalError('');
    if (!validate()) return;

    try {
      await dispatch(loginUser({ email: email.trim().toLowerCase(), password })).unwrap();
    } catch (err) {
      setLocalError(err || 'Authentication failed. Please verify your email and password.');
    }
  };

  return (
    <AppBackground>
      <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
        <Emergency112Bar />

        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.keyboardView}
        >
          <ScrollView
            contentContainerStyle={styles.scrollContent}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {/* Cosmic Brand Header */}
            <View style={styles.brandHeader}>
              <LinearGradient
                colors={colors.gradientPrimary || ['#CA2851', '#FF6766']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.shieldCircle}
              >
                <Ionicons name="shield-checkmark" size={32} color="#FFFFFF" />
              </LinearGradient>
              <Text style={[typography.h1, styles.brandTitle, { color: colors.textPrimary }]}>SafeCircle</Text>
              <Text style={[typography.bodySmall, styles.brandTagline, { color: colors.textSecondary }]}>
                Safe Today, Strong Tomorrow
              </Text>
            </View>

            {/* Translucent Cosmic Glass Login Card */}
            <View
              style={[
                styles.glassCard,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.border
                }
              ]}
            >
              <Text style={[typography.h2, { color: colors.textPrimary }]}>Welcome Back</Text>
              <Text style={[typography.bodySmall, { color: colors.textSecondary, marginTop: 4, marginBottom: 18 }]}>
                Sign in to access your verified community circle and safety tools.
              </Text>

              {(localError || authError) ? (
                <View style={{ marginBottom: 14 }}>
                  <ErrorMessage
                    message={localError || authError}
                    onRetry={() => setLocalError('')}
                  />
                </View>
              ) : null}

              <AppInput
                label="Email Address"
                placeholder="you@example.com"
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
                value={email}
                onChangeText={setEmail}
                error={errors.email}
                leftIcon={<Ionicons name="mail-outline" size={18} color={colors.textMuted} />}
              />

              <AppInput
                label="Password"
                placeholder="Enter your password"
                isPassword
                value={password}
                onChangeText={setPassword}
                error={errors.password}
                leftIcon={<Ionicons name="lock-closed-outline" size={18} color={colors.textMuted} />}
              />

              <AppButton
                title="Sign In"
                size="lg"
                onPress={handleLogin}
                loading={isLoading}
                style={{ marginTop: 6 }}
                icon={<Ionicons name="log-in-outline" size={18} color="#FFFFFF" />}
              />
            </View>

            {/* Registration Redirect */}
            <View style={styles.footer}>
              <Text style={[styles.footerText, { color: colors.textSecondary }]}>
                Don't have an account yet?{' '}
              </Text>
              <TouchableOpacity onPress={() => navigation.navigate('Register')} activeOpacity={0.75}>
                <Text style={[styles.footerLink, { color: colors.secondary }]}>Register here</Text>
              </TouchableOpacity>
            </View>

            {/* Runtime Server Connection Pill */}
            <TouchableOpacity
              onPress={() => setServerModalVisible(true)}
              style={[styles.serverPill, { backgroundColor: colors.surface, borderColor: colors.border }]}
              activeOpacity={0.8}
            >
              <Ionicons name="server-outline" size={13} color={colors.textMuted} style={{ marginRight: 6 }} />
              <Text style={[styles.serverText, { color: colors.textSecondary }]} numberOfLines={1}>
                Server: {serverUrl.replace(/^https?:\/\//i, '')}
              </Text>
              <Text style={[styles.serverChangeText, { color: colors.secondary }]}>Change</Text>
            </TouchableOpacity>
          </ScrollView>
        </KeyboardAvoidingView>

        <ServerConnectionModal
          visible={serverModalVisible}
          onClose={() => setServerModalVisible(false)}
          onSaved={(newUrl) => {
            setServerUrl(newUrl);
            setLocalError('');
          }}
        />
      </SafeAreaView>
    </AppBackground>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  keyboardView: { flex: 1 },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: 20,
    paddingVertical: 18
  },
  brandHeader: {
    alignItems: 'center',
    marginBottom: 22
  },
  shieldCircle: {
    width: 68,
    height: 68,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#CA2851',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.24,
    shadowRadius: 14,
    elevation: 4,
    marginBottom: 12
  },
  brandTitle: {
    fontSize: 28,
    letterSpacing: -0.5
  },
  brandTagline: {
    fontSize: 13.5,
    marginTop: 4
  },
  glassCard: {
    borderWidth: 1,
    borderRadius: 24,
    padding: 20,
    shadowColor: '#1A1A22',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.06,
    shadowRadius: 18,
    elevation: 3
  },
  footer: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 22
  },
  footerText: { fontSize: 14 },
  footerLink: { fontSize: 14, fontWeight: '700' },
  serverPill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'center',
    marginTop: 18,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 16,
    borderWidth: 1
  },
  serverText: {
    fontSize: 11.5,
    maxWidth: 210
  },
  serverChangeText: {
    fontSize: 11.5,
    fontWeight: '700',
    marginLeft: 8
  }
});

export default LoginScreen;
