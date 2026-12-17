import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import ConversationsListScreen from '../screens/chat/ConversationsListScreen.js';
import DiscussionThreadsScreen from '../screens/community/DiscussionThreadsScreen.js';
import DirectChatScreen from '../screens/chat/DirectChatScreen.js';
import GroupMembersScreen from '../screens/chat/GroupMembersScreen.js';
import NoticeBoardScreen from '../screens/community/NoticeBoardScreen.js';
import NotificationsScreen from '../screens/notifications/NotificationsScreen.js';
import VideoKycScreen from '../screens/profile/VideoKycScreen.js';
import { useTheme } from '../theme/ThemeContext.js';

const Stack = createNativeStackNavigator();

export const CommunityStackNavigator = () => {
  const { colors } = useTheme();

  return (
    <Stack.Navigator
      initialRouteName="ConversationsList"
      screenOptions={{
        headerStyle: { backgroundColor: colors.tabBarBg },
        headerTintColor: colors.textPrimary,
        headerTitleStyle: { fontWeight: '700' },
        headerShadowVisible: false
      }}
    >
      <Stack.Screen
        name="ConversationsList"
        component={ConversationsListScreen}
        options={{ title: 'Messages & Community' }}
      />
      <Stack.Screen
        name="DiscussionThreads"
        component={DiscussionThreadsScreen}
        options={{ title: 'Neighborhood Group' }}
      />
      <Stack.Screen
        name="DirectChat"
        component={DirectChatScreen}
        options={{ headerShown: false }}
      />
      <Stack.Screen
        name="GroupMembers"
        component={GroupMembersScreen}
        options={{ title: 'Verified Members' }}
      />
      <Stack.Screen
        name="NoticeBoard"
        component={NoticeBoardScreen}
        options={{ title: 'Safety Bulletins' }}
      />
      <Stack.Screen
        name="Notifications"
        component={NotificationsScreen}
        options={{ title: 'Emergency Notifications' }}
      />
      <Stack.Screen
        name="VideoKyc"
        component={VideoKycScreen}
        options={{ title: 'Police Video KYC' }}
      />
    </Stack.Navigator>
  );
};

export default CommunityStackNavigator;

