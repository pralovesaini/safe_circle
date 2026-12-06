import React from 'react';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { getFocusedRouteNameFromRoute } from '@react-navigation/native';
import { View, Text } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useSelector } from 'react-redux';
import HomeStackNavigator from './HomeStackNavigator.js';
import ReportsStackNavigator from './ReportsStackNavigator.js';
import CommunityStackNavigator from './CommunityStackNavigator.js';
import ProfileStackNavigator from './ProfileStackNavigator.js';
import MapStackNavigator from './MapStackNavigator.js';
import SOSScreen from '../screens/sos/SOSScreen.js';
import GlobalNotificationBridge from '../components/GlobalNotificationBridge.js';
import { useTheme } from '../theme/ThemeContext.js';

const Tab = createBottomTabNavigator();

export const MainTabNavigator = () => {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const bottomPad = Math.max(insets.bottom, 8);
  const unreadChatUsersCount = useSelector((state) => state.chat.unreadChatUsersCount || 0);
  const incomingRequestsCount = useSelector((state) => state.chat.incomingRequestsCount || 0);
  const chatTabBadgeCount = unreadChatUsersCount + incomingRequestsCount;
  const baseTabBarStyle = {
    backgroundColor: colors.tabBarBg,
    borderTopColor: colors.tabBarBorder,
    borderTopWidth: 1,
    height: 60 + bottomPad,
    paddingBottom: bottomPad,
    paddingTop: 6
  };

  const renderIcon = (focused, activeName, inactiveName, color, size = 21, badgeCount = 0) => (
    <View style={{ alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ position: 'relative' }}>
        <Ionicons name={focused ? activeName : inactiveName} size={size} color={color} />
        {badgeCount > 0 && (
          <View
            style={{
              position: 'absolute',
              top: -5,
              right: -10,
              minWidth: 18,
              height: 18,
              borderRadius: 9,
              backgroundColor: '#EF4444',
              borderWidth: 1.5,
              borderColor: colors.tabBarBg || '#14080E',
              alignItems: 'center',
              justifyContent: 'center',
              paddingHorizontal: 4
            }}
          >
            <Text style={{ color: '#FFFFFF', fontSize: 10, fontWeight: '800', includeFontPadding: false }}>
              {badgeCount > 99 ? '99+' : String(badgeCount)}
            </Text>
          </View>
        )}
      </View>
      {focused && (
        <View
          style={{
            width: 22,
            height: 2.5,
            borderRadius: 2,
            backgroundColor: color,
            marginTop: 2
          }}
        />
      )}
    </View>
  );

  return (
    <View style={{ flex: 1 }}>
      <Tab.Navigator
        screenOptions={{
        headerShown: false,
        tabBarHideOnKeyboard: true,
        tabBarStyle: baseTabBarStyle,
        tabBarActiveTintColor: colors.tabBarActive,
        tabBarInactiveTintColor: colors.tabBarInactive,
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: '700',
          marginTop: 2
        }
      }}
    >
      <Tab.Screen
        name="HomeTab"
        component={HomeStackNavigator}
        options={{
          tabBarLabel: 'Home',
          tabBarIcon: ({ focused, color }) => renderIcon(focused, 'home', 'home-outline', color)
        }}
      />
      <Tab.Screen
        name="MapTab"
        component={MapStackNavigator}
        options={{
          tabBarLabel: 'Map',
          tabBarIcon: ({ focused, color }) => renderIcon(focused, 'map', 'map-outline', color)
        }}
      />
      <Tab.Screen
        name="SOSTab"
        component={SOSScreen}
        options={{
          tabBarLabel: 'SOS',
          tabBarActiveTintColor: colors.emergency,
          tabBarIcon: ({ focused, color }) =>
            renderIcon(focused, 'alert-circle', 'alert-circle-outline', focused ? colors.emergency : color, 23)
        }}
      />
      <Tab.Screen
        name="ReportsTab"
        component={ReportsStackNavigator}
        options={{
          tabBarLabel: 'Reports',
          tabBarIcon: ({ focused, color }) =>
            renderIcon(focused, 'document-text', 'document-text-outline', color)
        }}
      />
      <Tab.Screen
        name="CommunityTab"
        component={CommunityStackNavigator}
        options={({ route }) => {
          const routeName = getFocusedRouteNameFromRoute(route) ?? 'ConversationsList';
          const hideTabs = routeName === 'DirectChat' || routeName === 'DiscussionThreads';
          return {
            tabBarLabel: 'Chat',
            tabBarStyle: hideTabs ? { display: 'none' } : baseTabBarStyle,
            tabBarIcon: ({ focused, color }) =>
              renderIcon(
                focused,
                'chatbubble-ellipses',
                'chatbubble-ellipses-outline',
                color,
                21,
                chatTabBadgeCount
              )
          };
        }}
      />
      <Tab.Screen
        name="ProfileTab"
        component={ProfileStackNavigator}
        options={{
          tabBarLabel: 'Settings',
          tabBarIcon: ({ focused, color }) => renderIcon(focused, 'settings', 'settings-outline', color)
        }}
      />
      </Tab.Navigator>
      <GlobalNotificationBridge />
    </View>
  );
};

export default MainTabNavigator;

