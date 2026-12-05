import React from 'react';
import { StyleSheet, View, Text, Modal, TouchableOpacity } from 'react-native';
import { useTheme } from '../theme/ThemeContext.js';
import AppButton from './AppButton.js';

export const ConfirmationModal = ({
  visible,
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  isDestructive = false,
  onConfirm,
  onCancel,
  loading = false
}) => {
  const { colors, typography, spacing } = useTheme();

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <View style={styles.overlay}>
        <View
          style={[
            styles.container,
            {
              backgroundColor: colors.surface,
              borderColor: colors.border,
              borderRadius: spacing.borderRadius.lg,
              padding: spacing.xl
            }
          ]}
        >
          <Text style={[typography.h3, { color: colors.textPrimary, marginBottom: spacing.sm }]}>
            {title}
          </Text>
          <Text
            style={[
              typography.body,
              { color: colors.textSecondary, marginBottom: spacing.lg, lineHeight: 20 }
            ]}
          >
            {message}
          </Text>

          <View style={styles.actions}>
            <TouchableOpacity
              onPress={onCancel}
              disabled={loading}
              style={[
                styles.cancelBtn,
                { borderColor: colors.border, borderRadius: spacing.borderRadius.md }
              ]}
            >
              <Text style={[typography.button, { color: colors.textSecondary }]}>
                {cancelLabel}
              </Text>
            </TouchableOpacity>

            <AppButton
              title={confirmLabel}
              onPress={onConfirm}
              variant={isDestructive ? 'danger' : 'primary'}
              size="sm"
              loading={loading}
              style={{ flex: 1, marginLeft: spacing.sm }}
            />
          </View>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24
  },
  container: {
    width: '100%',
    maxWidth: 380,
    borderWidth: 1
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center'
  },
  cancelBtn: {
    flex: 1,
    paddingVertical: 10,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    marginRight: 8
  }
});

export default ConfirmationModal;

