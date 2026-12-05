import React from 'react';
import { StyleSheet, TouchableOpacity, Text, ActivityIndicator, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useTheme } from '../theme/ThemeContext.js';

export const AppButton = ({
  title,
  onPress,
  variant = 'primary', // 'primary' | 'secondary' | 'danger' | 'outline' | 'text'
  size = 'md',        // 'sm' | 'md' | 'lg'
  disabled = false,
  loading = false,
  style,
  textStyle,
  icon = null
}) => {
  const { isDark, colors, typography } = useTheme();

  const isGradient = !disabled && (variant === 'primary' || variant === 'secondary' || variant === 'danger');

  const getGradientColors = () => {
    if (variant === 'danger') {
      return colors.gradientDanger || [colors.emergency, colors.danger];
    }
    if (variant === 'secondary') {
      return [colors.secondary, colors.primaryDark || colors.primary];
    }
    return colors.gradientPrimary || [colors.primary, colors.secondary];
  };

  const getFlatBackgroundColor = () => {
    if (disabled) return isDark ? 'rgba(139, 92, 246, 0.22)' : colors.border;
    if (variant === 'outline' || variant === 'text') return 'transparent';
    return colors.primary;
  };

  const getTextColor = () => {
    if (disabled) return colors.textMuted;
    switch (variant) {
      case 'outline':
      case 'text':
        return isDark ? '#E9D5FF' : colors.primary;
      case 'secondary':
      case 'danger':
      case 'primary':
      default:
        return '#FFFFFF';
    }
  };

  const getPadding = () => {
    switch (size) {
      case 'sm':
        return { paddingVertical: 9, paddingHorizontal: 14, minHeight: 38 };
      case 'lg':
        return { paddingVertical: 15, paddingHorizontal: 22, minHeight: 52 };
      case 'md':
      default:
        return { paddingVertical: 12, paddingHorizontal: 18, minHeight: 48 };
    }
  };

  const borderRadius = 16;
  const content = loading ? (
    <ActivityIndicator color={getTextColor()} size="small" />
  ) : (
    <View style={styles.contentRow}>
      {icon}
      <Text
        style={[
          typography.button,
          { color: getTextColor(), marginLeft: icon ? 8 : 0 },
          textStyle
        ]}
      >
        {title}
      </Text>
    </View>
  );

  if (isGradient) {
    return (
      <TouchableOpacity
        activeOpacity={0.85}
        onPress={onPress}
        disabled={disabled || loading}
        style={[
          styles.outerShadow,
          { borderRadius },
          variant === 'danger' && styles.dangerGlow,
          style
        ]}
      >
        <LinearGradient
          colors={getGradientColors()}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          style={[styles.base, getPadding(), { borderRadius }]}
        >
          {content}
        </LinearGradient>
      </TouchableOpacity>
    );
  }

  return (
    <TouchableOpacity
      activeOpacity={0.8}
      onPress={onPress}
      disabled={disabled || loading}
      style={[
        styles.base,
        getPadding(),
        {
          backgroundColor: getFlatBackgroundColor(),
          borderRadius,
          borderColor: variant === 'outline' ? (isDark ? 'rgba(167, 139, 250, 0.45)' : colors.primary) : 'transparent',
          borderWidth: variant === 'outline' ? 1.5 : 0
        },
        style
      ]}
    >
      {content}
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  outerShadow: {
    shadowColor: '#C81938',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.28,
    shadowRadius: 10,
    elevation: 5
  },
  dangerGlow: {
    shadowColor: '#F43F5E'
  },
  base: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center'
  },
  contentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center'
  }
});

export default AppButton;
