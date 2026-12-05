import React, { useState, useEffect } from 'react';
import {
  Modal,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  KeyboardAvoidingView,
  Platform
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../theme/ThemeContext.js';
import { AppInput } from './AppInput.js';
import { AppButton } from './AppButton.js';
import {
  getCurrentServerUrl,
  testServerHealth,
  updateServerUrl,
  resetServerUrl
} from '../services/api.js';
import chatSocket from '../services/chatSocket.js';

export const ServerConnectionModal = ({ visible, onClose, onSaved }) => {
  const { colors, typography } = useTheme();
  const [urlInput, setUrlInput] = useState(getCurrentServerUrl());
  const [testing, setTesting] = useState(false);
  const [statusMessage, setStatusMessage] = useState(null);
  const [isSuccess, setIsSuccess] = useState(false);

  useEffect(() => {
    if (visible) {
      setUrlInput(getCurrentServerUrl());
      setStatusMessage(null);
      setIsSuccess(false);
    }
  }, [visible]);

  const handleTestAndSave = async () => {
    setTesting(true);
    setStatusMessage(null);
    setIsSuccess(false);
    try {
      const result = await testServerHealth(urlInput);
      const saved = await updateServerUrl(result.serverUrl);
      chatSocket.disconnect();
      setUrlInput(saved);
      setIsSuccess(true);
      setStatusMessage(`Connected cleanly to ${saved}`);
      if (onSaved) onSaved(saved);
    } catch (err) {
      setIsSuccess(false);
      setStatusMessage(
        err?.message || 'Could not reach server. Confirm your Mac Wi-Fi IP and port 8000.'
      );
    } finally {
      setTesting(false);
    }
  };

  const handleReset = async () => {
    const defUrl = await resetServerUrl();
    chatSocket.disconnect();
    setUrlInput(defUrl);
    setIsSuccess(true);
    setStatusMessage(`Reset to default: ${defUrl}`);
    if (onSaved) onSaved(defUrl);
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.overlay}
      >
        <View
          style={[
            styles.card,
            { backgroundColor: colors.surfaceElevated || '#1D1438', borderColor: colors.border }
          ]}
        >
          <View style={styles.headerRow}>
            <View style={[styles.iconBox, { backgroundColor: colors.primaryLight }]}>
              <Ionicons name="server-outline" size={20} color={colors.secondary} />
            </View>
            <View style={{ flex: 1, marginLeft: 10 }}>
              <Text style={[typography.h3, { color: colors.textPrimary }]}>Backend Server URL</Text>
              <Text style={[typography.caption, { color: colors.textSecondary }]}>
                Update Mac IP or tunnel URL without reinstalling
              </Text>
            </View>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
              <Ionicons name="close" size={22} color={colors.textMuted} />
            </TouchableOpacity>
          </View>

          <AppInput
            label="Server Host / IP"
            placeholder="e.g. 10.123.47.101 or https://your-url"
            value={urlInput}
            onChangeText={setUrlInput}
            autoCapitalize="none"
            autoCorrect={false}
            leftIcon={<Ionicons name="globe-outline" size={18} color={colors.textMuted} />}
            helperText="If you enter just a local IP (like 10.123.47.101), :8000 is added automatically."
          />

          {statusMessage ? (
            <View
              style={[
                styles.statusBox,
                {
                  backgroundColor: isSuccess ? colors.successBg : colors.emergencyBg,
                  borderColor: (isSuccess ? colors.success : colors.emergency) + '55'
                }
              ]}
            >
              <Ionicons
                name={isSuccess ? 'checkmark-circle' : 'alert-circle'}
                size={16}
                color={isSuccess ? colors.success : colors.emergency}
                style={{ marginRight: 6 }}
              />
              <Text
                style={{
                  color: isSuccess ? colors.success : colors.emergency,
                  fontSize: 12,
                  flex: 1,
                  fontWeight: '600'
                }}
              >
                {statusMessage}
              </Text>
            </View>
          ) : null}

          <View style={styles.btnRow}>
            <AppButton
              title="Reset"
              variant="outline"
              size="sm"
              onPress={handleReset}
              style={{ flex: 0.8 }}
            />
            <AppButton
              title="Test & Save"
              variant="primary"
              size="sm"
              loading={testing}
              onPress={handleTestAndSave}
              style={{ flex: 1.4 }}
            />
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(5, 3, 14, 0.78)',
    justifyContent: 'center',
    padding: 20
  },
  card: {
    borderWidth: 1,
    borderRadius: 22,
    padding: 18
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 16
  },
  iconBox: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center'
  },
  closeBtn: {
    padding: 4
  },
  statusBox: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 10,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 14
  },
  btnRow: {
    flexDirection: 'row',
    gap: 10
  }
});

export default ServerConnectionModal;
