import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import HomeScreen from '../screens/home/HomeScreen.js';
import LocalitySelectScreen from '../screens/auth/LocalitySelectScreen.js';
import ReportIncidentScreen from '../screens/reports/ReportIncidentScreen.js';
import ReportDetailsScreen from '../screens/reports/ReportDetailsScreen.js';
import DiscussionThreadsScreen from '../screens/community/DiscussionThreadsScreen.js';
import HelpRequestsScreen from '../screens/help/HelpRequestsScreen.js';
import HelpRequestDetailsScreen from '../screens/help/HelpRequestDetailsScreen.js';
import SOSScreen from '../screens/sos/SOSScreen.js';
import MapScreen from '../screens/map/MapScreen.js';
import NotificationsScreen from '../screens/notifications/NotificationsScreen.js';
import VideoKycScreen from '../screens/profile/VideoKycScreen.js';
import { useTheme } from '../theme/ThemeContext.js';

const Stack = createNativeStackNavigator();

export const HomeStackNavigator = () => {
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
        name="HomeMain"
        component={HomeScreen}
        options={{ title: 'SafeCircle 🛡️', headerShown: false }}
      />
      <Stack.Screen
        name="NearbyMap"
        component={MapScreen}
        options={{ title: 'Nearby Safety Map' }}
      />
      <Stack.Screen
        name="LocalitySelect"
        component={LocalitySelectScreen}
        options={{ title: 'Change Locality' }}
      />
      <Stack.Screen
        name="ReportIncident"
        component={ReportIncidentScreen}
        options={{ title: 'Report Incident' }}
      />
      <Stack.Screen
        name="ReportDetails"
        component={ReportDetailsScreen}
        options={{ title: 'Incident Details' }}
      />
      <Stack.Screen
        name="DiscussionThreads"
        component={DiscussionThreadsScreen}
        options={{ title: 'Community Updates' }}
      />
      <Stack.Screen
        name="HelpRequests"
        component={HelpRequestsScreen}
        options={{ title: 'Community Mutual Aid' }}
      />
      <Stack.Screen
        name="HelpRequestDetails"
        component={HelpRequestDetailsScreen}
        options={{ title: 'Mutual Aid Request' }}
      />
      <Stack.Screen
        name="SOS"
        component={SOSScreen}
        options={{ title: 'Emergency SOS', headerTintColor: colors.emergency }}
      />
      <Stack.Screen
        name="Notifications"
        component={NotificationsScreen}
        options={{ title: 'Notifications Center' }}
      />
      <Stack.Screen
        name="VideoKyc"
        component={VideoKycScreen}
        options={{ title: 'Police Video KYC' }}
      />
    </Stack.Navigator>
  );
};

export default HomeStackNavigator;

