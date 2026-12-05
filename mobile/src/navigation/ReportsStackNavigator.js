import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import ReportHistoryScreen from '../screens/reports/ReportHistoryScreen.js';
import ReportIncidentScreen from '../screens/reports/ReportIncidentScreen.js';
import ReportDetailsScreen from '../screens/reports/ReportDetailsScreen.js';
import DiscussionThreadsScreen from '../screens/community/DiscussionThreadsScreen.js';
import { useTheme } from '../theme/ThemeContext.js';

const Stack = createNativeStackNavigator();

export const ReportsStackNavigator = () => {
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
        name="ReportsHistory"
        component={ReportHistoryScreen}
        options={{ title: 'Locality Incident Feed' }}
      />
      <Stack.Screen
        name="ReportIncident"
        component={ReportIncidentScreen}
        options={{ title: 'New Safety Report' }}
      />
      <Stack.Screen
        name="ReportDetails"
        component={ReportDetailsScreen}
        options={{ title: 'Incident Report Details' }}
      />
      <Stack.Screen
        name="DiscussionThreads"
        component={DiscussionThreadsScreen}
        options={{ title: 'Discussion Thread' }}
      />
    </Stack.Navigator>
  );
};

export default ReportsStackNavigator;

