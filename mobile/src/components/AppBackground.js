import React from 'react';
import { StyleSheet } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useTheme } from '../theme/ThemeContext.js';

/**
 * Unified silky Plum-Obsidian surface backdrop matching the SafeCircle dark rose palette.
 */
export const AppBackground = ({ children, style }) => {
  const { colors } = useTheme();

  return (
    <LinearGradient
      colors={colors.gradientBg || ['#FFFFFF', '#FFF9F6', '#FDF6F7']}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={[styles.container, style]}
    >
      {children}
    </LinearGradient>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1
  }
});

export default AppBackground;
