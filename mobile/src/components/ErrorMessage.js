import React from 'react';
import { StyleSheet, View, Text, TouchableOpacity } from 'react-native';
import { useTheme } from '../theme/ThemeContext.js';

export const ErrorMessage = ({ message, onRetry = null, style }) => {
  const { colors, typography, spacing } = useTheme();

  if (!message) return null;

  return (
    <View
      style={[
        styles.banner,
        {
          backgroundColor: colors.dangerBg,
          borderColor: colors.danger,
          borderRadius: spacing.borderRadius.md,
          padding: spacing.md
        },
        style
      ]}
    >
      <Text style={styles.icon}>⚠️</Text>
      <View style={styles.content}>
        <Text style={[typography.caption, { color: colors.danger, fontWeight: '600' }]}>
          {message}
        </Text>
      </View>
      {onRetry ? (
        <TouchableOpacity onPress={onRetry} style={styles.retryBtn}>
          <Text style={[typography.caption, { color: colors.danger, fontWeight: '700' }]}>
            Retry
          </Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    marginVertical: 8
  },
  icon: {
    fontSize: 16,
    marginRight: 8
  },
  content: {
    flex: 1
  },
  retryBtn: {
    marginLeft: 8,
    paddingHorizontal: 8,
    paddingVertical: 4
  }
});

export default ErrorMessage;

