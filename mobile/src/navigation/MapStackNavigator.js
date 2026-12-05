import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import MapScreen from '../screens/map/MapScreen.js';
import LocalitySelectScreen from '../screens/auth/LocalitySelectScreen.js';
import { useTheme } from '../theme/ThemeContext.js';

const Stack = createNativeStackNavigator();

export const MapStackNavigator = () => {
  const { colors } = useTheme();

  return (
    <Stack.Navigator
      screenOptions={{
        headerStyle: { backgroundColor: colors.tabBarBg },
        headerTintColor: colors.textPrimary,
        headerTitleStyle: { fontWeight: '700' },
        headerShadowVisible: false
      }}
    >
      <Stack.Screen
        name="MapMain"
        component={MapScreen}
        options={{ headerShown: false }}
      />
      <Stack.Screen
        name="LocalitySelect"
        component={LocalitySelectScreen}
        options={{ title: 'Select Locality' }}
      />
    </Stack.Navigator>
  );
};

export default MapStackNavigator;
