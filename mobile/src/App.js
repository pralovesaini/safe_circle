import React, { useEffect, useState } from 'react';
import { Provider } from 'react-redux';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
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

  useEffect(() => {
    let active = true;
    loadSavedServerUrl().finally(() => {
      if (active) setServerReady(true);
    });
    return () => {
      active = false;
    };
  }, []);

  if (!serverReady) {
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
