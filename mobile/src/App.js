import React, { useEffect, useState } from 'react';
import { Provider } from 'react-redux';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { useFonts } from 'expo-font';
import {
  PlusJakartaSans_600SemiBold,
  PlusJakartaSans_700Bold,
  PlusJakartaSans_800ExtraBold
} from '@expo-google-fonts/plus-jakarta-sans';
import {
  SourceSans3_400Regular,
  SourceSans3_500Medium,
  SourceSans3_600SemiBold,
  SourceSans3_700Bold
} from '@expo-google-fonts/source-sans-3';
import store from './redux/store';
import { ThemeProvider, useTheme } from './theme';
import AppNavigator from './navigation/AppNavigator';
import { loadSavedServerUrl } from './services/api';

const ThemedStatusBar = () => {
  const { isDark } = useTheme();
  return <StatusBar style={isDark ? 'light' : 'dark'} />;
};

/**
 * Root SafeCircle Application Component
 */
export default function App() {
  const [serverReady, setServerReady] = useState(false);
  const [fontsLoaded, fontError] = useFonts({
    PlusJakartaSans_600SemiBold,
    PlusJakartaSans_700Bold,
    PlusJakartaSans_800ExtraBold,
    SourceSans3_400Regular,
    SourceSans3_500Medium,
    SourceSans3_600SemiBold,
    SourceSans3_700Bold
  });

  useEffect(() => {
    let active = true;
    loadSavedServerUrl().finally(() => {
      if (active) setServerReady(true);
    });
    return () => {
      active = false;
    };
  }, []);

  if (!serverReady || (!fontsLoaded && !fontError)) {
    return null;
  }

  return (
    <Provider store={store}>
      <SafeAreaProvider>
        <ThemeProvider>
          <ThemedStatusBar />
          <AppNavigator />
        </ThemeProvider>
      </SafeAreaProvider>
    </Provider>
  );
}
