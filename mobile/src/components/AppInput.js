import React, { useState } from 'react';
import { StyleSheet, View, Text, TextInput, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../theme/ThemeContext.js';

export const AppInput = ({
  label,
  value,
  onChangeText,
  placeholder,
  error,
  secureTextEntry = false,
  isPassword = false,
  keyboardType = 'default',
  autoCapitalize = 'none',
  autoCorrect = true,
  editable = true,
  maxLength,
  multiline = false,
  numberOfLines = 1,
  returnKeyType,
  onSubmitEditing,
  style,
  containerStyle,
  inputStyle,
  leftIcon = null,
  helperText = null
}) => {
  const { isDark, colors, typography } = useTheme();
  const [isFocused, setIsFocused] = useState(false);
  const isSecret = Boolean(secureTextEntry || isPassword);
  const [isPasswordVisible, setIsPasswordVisible] = useState(!isSecret);

  const inputSurface = editable
    ? colors.inputBg || colors.surface
    : colors.surfaceSecondary || '#F1F5F9';

  return (
    <View style={[styles.container, containerStyle, style]}>
      {label ? (
        <Text
          style={[
            typography.subtitle,
            {
              color: isDark ? colors.textSecondary : colors.textPrimary,
              fontSize: 13,
              fontWeight: '600',
              marginBottom: 6
            }
          ]}
        >
          {label}
        </Text>
      ) : null}

      <View
        style={[
          styles.inputWrapper,
          {
            backgroundColor: inputSurface,
            borderColor: error
              ? colors.danger
              : isFocused
              ? colors.primary
              : colors.border,
            borderWidth: isFocused ? 1.5 : 1,
            borderRadius: 14
          }
        ]}
      >
        {leftIcon ? <View style={styles.leftIcon}>{leftIcon}</View> : null}

        <TextInput
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={colors.textMuted}
          secureTextEntry={isSecret && !isPasswordVisible}
          keyboardType={keyboardType}
          autoCapitalize={autoCapitalize}
          autoCorrect={autoCorrect}
          editable={editable}
          maxLength={maxLength}
          multiline={multiline}
          numberOfLines={numberOfLines}
          returnKeyType={returnKeyType}
          onSubmitEditing={onSubmitEditing}
          onFocus={() => setIsFocused(true)}
          onBlur={() => setIsFocused(false)}
          style={[
            styles.input,
            typography.body,
            {
              color: colors.textPrimary,
              minHeight: multiline ? numberOfLines * 24 : 46
            },
            inputStyle
          ]}
        />

        {isSecret ? (
          <TouchableOpacity
            onPress={() => setIsPasswordVisible((v) => !v)}
            style={styles.eyeButton}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          >
            <Ionicons
              name={isPasswordVisible ? 'eye-off-outline' : 'eye-outline'}
              size={20}
              color={colors.textMuted}
            />
          </TouchableOpacity>
        ) : null}
      </View>

      {error ? (
        <Text style={[typography.caption, { color: colors.danger, marginTop: 4 }]}>
          {error}
        </Text>
      ) : helperText ? (
        <Text style={[typography.caption, { color: colors.textMuted, marginTop: 4 }]}>
          {helperText}
        </Text>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    marginBottom: 16
  },
  inputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12
  },
  leftIcon: {
    marginRight: 8
  },
  input: {
    flex: 1,
    paddingVertical: 10
  },
  eyeButton: {
    padding: 6
  }
});

export default AppInput;
