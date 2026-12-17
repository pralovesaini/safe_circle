import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import ProfileScreen from '../screens/profile/ProfileScreen.js';
import TrustedContactsScreen from '../screens/profile/TrustedContactsScreen.js';
import SettingsScreen from '../screens/profile/SettingsScreen.js';
import LocalitySelectScreen from '../screens/auth/LocalitySelectScreen.js';
import VideoKycScreen from '../screens/profile/VideoKycScreen.js';
import { useTheme } from '../theme/ThemeContext.js';

const Stack = createNativeStackNavigator();

export const ProfileStackNavigator = () => {
  const { colors } = useTheme();

  return (
    <Stack.Navigator
      initialRouteName="ProfileMain"
      screenOptions={{
        headerStyle: { backgroundColor: colors.tabBarBg },
        headerTintColor: colors.textPrimary,
        headerTitleStyle: { fontWeight: '700' },
        headerShadowVisible: false
      }}
    >
      <Stack.Screen
        name="ProfileMain"
        component={ProfileScreen}
        options={{ title: 'My Citizen Profile' }}
      />
      <Stack.Screen
        name="TrustedContacts"
        component={TrustedContactsScreen}
        options={{ title: 'Trusted Contacts (SOS)' }}
      />
      <Stack.Screen
        name="Settings"
        component={SettingsScreen}
        options={{ title: 'Settings & Privacy' }}
      />
      <Stack.Screen
        name="LocalitySelect"
        component={LocalitySelectScreen}
        options={{ title: 'Change Locality' }}
      />
      <Stack.Screen
        name="VideoKyc"
        component={VideoKycScreen}
        options={{ title: 'Police Video KYC' }}
      />
    </Stack.Navigator>
  );
};

export default ProfileStackNavigator;

