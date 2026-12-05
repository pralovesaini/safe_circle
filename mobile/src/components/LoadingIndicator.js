import React from 'react';
import { StyleSheet, View, Text, ActivityIndicator } from 'react-native';
import { useTheme } from '../theme/ThemeContext.js';

export const LoadingIndicator = ({ message = 'Loading...', fullScreen = false }) => {
  const { colors, typography, spacing } = useTheme();

  return (
    <View
      style={[
        styles.container,
        fullScreen && [styles.fullScreen, { backgroundColor: colors.background }]
      ]}
    >
      <ActivityIndicator size="large" color={colors.primary} />
      {message ? (
        <Text
          style={[
            typography.body,
            { color: colors.textSecondary, marginTop: spacing.md }
          ]}
        >
          {message}
        </Text>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    padding: 24,
    alignItems: 'center',
    justifyContent: 'center'
  },
  fullScreen: {
    flex: 1
  }
});

export default LoadingIndicator;

