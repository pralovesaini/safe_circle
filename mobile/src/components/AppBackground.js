import React from 'react';
import { StyleSheet, View, Image } from 'react-native';
import { useTheme } from '../theme/ThemeContext.js';

const COSMIC_BG = require('../../assets/images/cosmic-bg.jpg');

/**
 * Full-screen adaptive background:
 * - Dark mode renders the midnight cosmic violet/magenta silk wallpaper with a subtle contrast scrim.
 * - Light mode falls back cleanly to colors.background.
 */
export const AppBackground = ({ children, style }) => {
  const { isDark, colors } = useTheme();

  if (!isDark) {
    return (
      <View style={[styles.container, { backgroundColor: colors.background }, style]}>
        {children}
      </View>
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: colors.background }, style]}>
      <Image source={COSMIC_BG} resizeMode="cover" style={styles.bgImage} />
      <View style={styles.scrim} pointerEvents="none" />
      <View style={styles.foreground}>{children}</View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1
  },
  bgImage: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: '100%',
    height: '100%',
    zIndex: 0
  },
  scrim: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: '100%',
    height: '100%',
    backgroundColor: 'rgba(7, 4, 18, 0.34)',
    zIndex: 1
  },
  foreground: {
    flex: 1,
    zIndex: 2
  }
});

export default AppBackground;
