import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import SplashScreen from '../screens/auth/SplashScreen.js';
import OnboardingScreen from '../screens/auth/OnboardingScreen.js';
import LoginScreen from '../screens/auth/LoginScreen.js';
import RegisterScreen from '../screens/auth/RegisterScreen.js';
import LocalitySelectScreen from '../screens/auth/LocalitySelectScreen.js';
import { useTheme } from '../theme/ThemeContext.js';

const Stack = createNativeStackNavigator();

export const AuthNavigator = () => {
  const { colors } = useTheme();

  return (
    <Stack.Navigator
      initialRouteName="Splash"
      screenOptions={{
        headerStyle: { backgroundColor: colors.tabBarBg },
        headerTintColor: colors.textPrimary,
        headerTitleStyle: { fontWeight: '700' },
        headerShadowVisible: false
      }}
    >
      <Stack.Screen
        name="Splash"
        component={SplashScreen}
        options={{ headerShown: false }}
      />
      <Stack.Screen
        name="Onboarding"
        component={OnboardingScreen}
        options={{ headerShown: false }}
      />
      <Stack.Screen
        name="Login"
        component={LoginScreen}
        options={{ title: 'SafeCircle Login', headerShown: false }}
      />
      <Stack.Screen
        name="Register"
        component={RegisterScreen}
        options={{ title: 'Create Account', headerShown: false }}
      />
      <Stack.Screen
        name="LocalitySelect"
        component={LocalitySelectScreen}
        options={{ title: 'Select Locality' }}
      />
    </Stack.Navigator>
  );
};

export default AuthNavigator;

