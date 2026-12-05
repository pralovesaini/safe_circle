import React from 'react';
import { StyleSheet, View, Text, TouchableOpacity, Linking, Alert } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../theme/ThemeContext.js';

export const Emergency112Bar = () => {
  const { colors, spacing } = useTheme();

  const handleCall112 = async () => {
    try {
      const supported = await Linking.canOpenURL('tel:112');
      if (supported) {
        await Linking.openURL('tel:112');
      } else {
        Alert.alert('Emergency Dialer Unavailable', 'Please dial 112 directly from your phone dialer.');
      }
    } catch (e) {
      Alert.alert('Emergency Dialer Unavailable', 'Please dial 112 directly from your phone dialer.');
    }
  };

  return (
    <View
      style={[
        styles.banner,
        {
          backgroundColor: colors.emergencyBg,
          borderColor: colors.emergency + '40',
          borderRadius: spacing.borderRadius.md,
          paddingHorizontal: 12,
          paddingVertical: 7,
          marginHorizontal: spacing.base,
          marginTop: 6,
          marginBottom: 4
        }
      ]}
    >
      <View style={styles.leftRow}>
        <Ionicons name="warning" size={16} color={colors.emergency} style={{ marginRight: 6 }} />
        <Text style={[styles.messageText, { color: colors.textPrimary }]} numberOfLines={1}>
          In immediate danger? Call 112
        </Text>
      </View>
      <TouchableOpacity
        activeOpacity={0.85}
        onPress={handleCall112}
        style={[
          styles.callButton,
          {
            backgroundColor: colors.emergency,
            borderRadius: 10
          }
        ]}
        accessibilityLabel="Call 112 directly"
      >
        <Ionicons name="call" size={13} color="#FFFFFF" style={{ marginRight: 4 }} />
        <Text style={styles.callButtonText}>112</Text>
      </TouchableOpacity>
    </View>
  );
};

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1
  },
  leftRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: 8
  },
  messageText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600'
  },
  callButton: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 6,
    paddingHorizontal: 11
  },
  callButtonText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800'
  }
});

export default Emergency112Bar;

