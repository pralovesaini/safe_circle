import React from 'react';
import { StyleSheet, View, TouchableOpacity } from 'react-native';
import { useTheme } from '../theme/ThemeContext.js';

export const AppCard = ({ children, onPress, style, variant = 'elevated' }) => {
  const { isDark, colors, spacing } = useTheme();

  const cardStyle = [
    styles.base,
    {
      backgroundColor: colors.surface,
      borderColor: colors.border,
      borderWidth: 1,
      borderRadius: 18,
      padding: spacing.base
    },
    variant === 'elevated' && [
      styles.shadow,
      {
        shadowColor: isDark ? '#000000' : '#CA2851',
        shadowOpacity: isDark ? 0.28 : 0.08
      }
    ],
    style
  ];

  if (onPress) {
    return (
      <TouchableOpacity activeOpacity={0.75} onPress={onPress} style={cardStyle}>
        {children}
      </TouchableOpacity>
    );
  }

  return <View style={cardStyle}>{children}</View>;
};

const styles = StyleSheet.create({
  base: {
    marginVertical: 6
  },
  shadow: {
    shadowOffset: { width: 0, height: 4 },
    shadowRadius: 12,
    elevation: 2
  }
});

export default AppCard;

