import React, { useState } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  StyleSheet,
  View,
  Text,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  TouchableOpacity,
  Alert
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useDispatch, useSelector } from 'react-redux';
import { useTheme } from '../../theme/ThemeContext.js';
import { AppBackground } from '../../components/AppBackground.js';
import { AppInput } from '../../components/AppInput.js';
import { AppButton } from '../../components/AppButton.js';
import { ErrorMessage } from '../../components/ErrorMessage.js';
import { Emergency112Bar } from '../../components/Emergency112Bar.js';
import { registerUser } from '../../redux/slices/authSlice.js';

export const RegisterScreen = ({ navigation }) => {
  const { colors, typography } = useTheme();
  const dispatch = useDispatch();
  const currentLocality = useSelector((state) => state.locality.currentLocality);
  const { isLoading, error: authError } = useSelector((state) => state.auth);

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [errors, setErrors] = useState({});
  const [localError, setLocalError] = useState('');

  const validate = () => {
    const newErrors = {};
    if (!fullName.trim() || fullName.trim().length < 2) {
      newErrors.fullName = 'Full name must be at least 2 characters';
    }
    if (!email.trim() || !/^\S+@\S+\.\S+$/.test(email.trim())) {
      newErrors.email = 'Please provide a valid email address';
    }
    if (!password || password.length < 8) {
      newErrors.password = 'Password must be at least 8 characters';
    } else if (!/^(?=.*[A-Za-z])(?=.*\d)/.test(password)) {
      newErrors.password = 'Must contain at least 1 letter and 1 number';
    }
    if (confirmPassword !== password) {
      newErrors.confirmPassword = 'Passwords do not match';
    }
    if (!currentLocality?._id) {
      Alert.alert('Select Locality', 'Please choose or detect your current locality before registering.');
      return false;
    }
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleRegister = async () => {
    setLocalError('');
    if (!validate()) return;

    try {
      await dispatch(
        registerUser({
          fullName: fullName.trim(),
          email: email.trim().toLowerCase(),
          password,
          confirmPassword,
          locality: currentLocality?._id
        })
      ).unwrap();
    } catch (err) {
      setLocalError(err || 'Registration failed. Please check the entered information.');
    }
  };

  return (
    <AppBackground>
      <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
        {/* Transparent Cosmic Top Bar */}
        <View style={styles.topNav}>
          <TouchableOpacity
            onPress={() => navigation.goBack()}
            style={[styles.backBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
            activeOpacity={0.8}
          >
            <Ionicons name="arrow-back" size={20} color={colors.textPrimary} />
          </TouchableOpacity>
          <Text style={[typography.h3, { color: colors.textPrimary, marginLeft: 12 }]}>
            Create Account
          </Text>
        </View>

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
            <View
              style={[
                styles.glassCard,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.border
                }
              ]}
            >
              <Text style={[typography.h2, { color: colors.textPrimary }]}>Join SafeCircle</Text>
              <Text style={[typography.bodySmall, { color: colors.textSecondary, marginTop: 4, marginBottom: 16 }]}>
                Privacy-first verification to connect with your local safety circle.
              </Text>

              {(localError || authError) ? (
                <View style={{ marginBottom: 12 }}>
                  <ErrorMessage
                    message={localError || authError}
                    onRetry={() => setLocalError('')}
                  />
                </View>
              ) : null}

              <AppInput
                label="Full Name"
                placeholder="Enter your full name"
                autoCapitalize="words"
                value={fullName}
                onChangeText={setFullName}
                error={errors.fullName}
                leftIcon={<Ionicons name="person-outline" size={18} color={colors.textMuted} />}
              />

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

              {/* Locality Picker Pill */}
              <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>Your Locality</Text>
              <TouchableOpacity
                activeOpacity={0.8}
                onPress={() => navigation.navigate('LocalitySelect')}
                style={[
                  styles.localityPill,
                  {
                    backgroundColor: colors.inputBg || colors.surfaceSecondary,
                    borderColor: currentLocality?._id ? colors.primary : colors.border
                  }
                ]}
              >
                <Ionicons
                  name="location-outline"
                  size={19}
                  color={currentLocality?.name ? colors.secondary : colors.textMuted}
                  style={{ marginRight: 10 }}
                />
                <View style={{ flex: 1 }}>
                  <Text
                    style={{
                      color: currentLocality?.name ? colors.textPrimary : colors.textMuted,
                      fontSize: 14,
                      fontWeight: currentLocality?.name ? '600' : '400'
                    }}
                    numberOfLines={1}
                  >
                    {currentLocality?.name || 'Detect GPS or search your area'}
                  </Text>
                </View>
                <View style={[styles.changeTag, { backgroundColor: colors.primaryLight }]}>
                  <Text style={{ color: colors.secondary, fontSize: 11, fontWeight: '700' }}>
                    {currentLocality?.name ? 'CHANGE' : 'SELECT'}
                  </Text>
                </View>
              </TouchableOpacity>

              <AppInput
                label="Password"
                placeholder="Min 8 chars, letters + numbers"
                isPassword
                value={password}
                onChangeText={setPassword}
                error={errors.password}
                helperText="Include at least 1 letter and 1 number."
                leftIcon={<Ionicons name="lock-closed-outline" size={18} color={colors.textMuted} />}
              />

              <AppInput
                label="Confirm Password"
                placeholder="Re-enter your password"
                isPassword
                value={confirmPassword}
                onChangeText={setConfirmPassword}
                error={errors.confirmPassword}
                leftIcon={<Ionicons name="shield-checkmark-outline" size={18} color={colors.textMuted} />}
              />

              <AppButton
                title="Create Account"
                size="lg"
                onPress={handleRegister}
                loading={isLoading}
                style={{ marginTop: 6 }}
                icon={<Ionicons name="person-add-outline" size={18} color="#FFFFFF" />}
              />
            </View>

            <View style={styles.footer}>
              <Text style={[styles.footerText, { color: colors.textSecondary }]}>
                Already have an account?{' '}
              </Text>
              <TouchableOpacity onPress={() => navigation.navigate('Login')} activeOpacity={0.75}>
                <Text style={[styles.footerLink, { color: colors.secondary }]}>Sign In</Text>
              </TouchableOpacity>
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </AppBackground>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  topNav: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: 6,
    paddingBottom: 6
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center'
  },
  keyboardView: { flex: 1 },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 28
  },
  glassCard: {
    borderWidth: 1,
    borderRadius: 24,
    padding: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.35,
    shadowRadius: 20,
    elevation: 6
  },
  fieldLabel: {
    fontSize: 13,
    fontWeight: '600',
    marginBottom: 6
  },
  localityPill: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 12,
    minHeight: 48,
    marginBottom: 16
  },
  changeTag: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
    marginLeft: 8
  },
  footer: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 20
  },
  footerText: { fontSize: 14 },
  footerLink: { fontSize: 14, fontWeight: '700' }
});

export default RegisterScreen;
