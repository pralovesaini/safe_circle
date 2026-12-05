import React, { useState, useEffect, useCallback } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  StyleSheet,
  View,
  Text,
  FlatList,
  TouchableOpacity,
  RefreshControl
} from 'react-native';
import { useSelector, useDispatch } from 'react-redux';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../theme/ThemeContext.js';
import { AppBackground } from '../../components/AppBackground.js';
import { AppCard } from '../../components/AppCard.js';
import { LoadingIndicator } from '../../components/LoadingIndicator.js';
import { EmptyState } from '../../components/EmptyState.js';
import chatApi from '../../services/chatApi.js';
import chatSocket from '../../services/chatSocket.js';
import { formatDate } from '../../utils/formatters.js';

export const ConversationsListScreen = ({ navigation }) => {
  const { colors, typography, spacing } = useTheme();
  const currentUser = useSelector((state) => state.auth.user);
  const currentLocality =
    useSelector((state) => state.locality.currentLocality) ||
    useSelector((state) => state.locality.selectedLocality) ||
    currentUser?.locality;

  const [conversations, setConversations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [activeLocalityMembers, setActiveLocalityMembers] = useState(0);

  const fetchConversations = useCallback(async () => {
    try {
      const res = await chatApi.getDirectConversations();
      const data = res?.data?.data || res?.data || res;
      setConversations(Array.isArray(data?.conversations) ? data.conversations : []);
    } catch (err) {
      console.warn('[ConversationsListScreen] Fetch error:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchConversations();
    const unsubscribeFocus = navigation.addListener('focus', () => {
      fetchConversations();
    });
    return unsubscribeFocus;
  }, [fetchConversations, navigation]);

  // Connect socket and listen for incoming messages to refresh conversation preview & badges
  useEffect(() => {
    chatSocket.connect();

    const unsubLocalityPresence = chatSocket.on('locality_presence', (data) => {
      if (data?.activeMemberCount !== undefined) {
        setActiveLocalityMembers(data.activeMemberCount);
      }
    });

    const unsubDirectMsg = chatSocket.on('receive_direct_message', () => {
      fetchConversations();
    });

    const unsubSentMsg = chatSocket.on('direct_message_sent', () => {
      fetchConversations();
    });

    const unsubRead = chatSocket.on('direct_messages_read', () => {
      fetchConversations();
    });

    return () => {
      unsubLocalityPresence();
      unsubDirectMsg();
      unsubSentMsg();
      unsubRead();
    };
  }, [fetchConversations]);

  const onRefresh = () => {
    setRefreshing(true);
    fetchConversations();
  };

  const handleOpenLocalityChat = () => {
    navigation.navigate('DiscussionThreads');
  };

  const handleOpenDirectChat = (conv) => {
    const peer = conv.user;
    if (!peer) return;
    navigation.navigate('DirectChat', {
      recipientId: peer._id,
      recipientName: peer.fullName,
      recipientRole: peer.role,
      recipientVerification: peer.verificationStatus
    });
  };

  const handleOpenMembersDirectory = () => {
    navigation.navigate('GroupMembers');
  };

  const renderConversationItem = ({ item }) => {
    const peer = item.user;
    if (!peer) return null;
    const isUnread = item.unreadCount > 0;

    return (
      <TouchableOpacity
        activeOpacity={0.7}
        onPress={() => handleOpenDirectChat(item)}
      >
        <AppCard
          style={[
            styles.convCard,
            {
              backgroundColor: isUnread ? (colors.card || '#F8FAFC') : colors.surface,
              borderColor: isUnread ? colors.primary : colors.border
            }
          ]}
        >
          <View style={styles.convRow}>
            {/* Avatar */}
            <View style={[styles.avatar, { backgroundColor: colors.primary }]}>
              <Text style={styles.avatarText}>
                {peer.fullName ? peer.fullName[0].toUpperCase() : '?'}
              </Text>
            </View>

            {/* Content */}
            <View style={{ flex: 1, marginLeft: 12 }}>
              <View style={styles.nameRow}>
                <View style={{ flexDirection: 'row', alignItems: 'center', flex: 1 }}>
                  <Text
                    style={[
                      typography.subtitle,
                      {
                        color: colors.textPrimary,
                        fontWeight: isUnread ? '800' : '600'
                      }
                    ]}
                    numberOfLines={1}
                  >
                    {peer.fullName}
                  </Text>
                  {peer.verificationStatus === 'VERIFIED' && (
                    <Text style={{ color: '#059669', fontSize: 11, marginLeft: 4, fontWeight: '800' }}>✓</Text>
                  )}
                  {peer.role === 'POLICE_ADMIN' && (
                    <Text style={{ fontSize: 12, marginLeft: 4 }}>👮</Text>
                  )}
                  {peer.role === 'MODERATOR' && (
                    <Text style={{ fontSize: 12, marginLeft: 4 }}>🛡️</Text>
                  )}
                </View>

                <Text style={[typography.caption, { color: colors.textMuted, fontSize: 11 }]}>
                  {formatDate(item.lastMessage?.createdAt)}
                </Text>
              </View>

              <View style={styles.previewRow}>
                <Text
                  style={[
                    styles.previewText,
                    {
                      color: isUnread ? colors.textPrimary : colors.textSecondary,
                      fontWeight: isUnread ? '700' : '400'
                    }
                  ]}
                  numberOfLines={1}
                >
                  {item.lastMessage?.text || 'Sent an attachment'}
                </Text>

                {isUnread && (
                  <View style={[styles.unreadBadge, { backgroundColor: colors.primary }]}>
                    <Text style={styles.unreadBadgeText}>{item.unreadCount}</Text>
                  </View>
                )}
              </View>
            </View>
          </View>
        </AppCard>
      </TouchableOpacity>
    );
  };

  return (
    <AppBackground>
      <SafeAreaView style={styles.container} edges={['bottom']}>
        {/* Locality Group Chat Featured Card */}
        <View style={styles.topSection}>
          <AppCard
            style={[
              styles.groupCard,
              { backgroundColor: colors.surface, borderColor: colors.primary }
            ]}
            onPress={handleOpenLocalityChat}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <View style={[styles.groupIconBox, { backgroundColor: colors.primaryLight }]}>
                <Ionicons name="shield-checkmark" size={24} color={colors.secondary} />
              </View>

            <View style={{ flex: 1, marginLeft: 12 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                <Text
                  style={[typography.h3, { color: colors.textPrimary, flex: 1, marginRight: 8 }]}
                  numberOfLines={1}
                >
                  {currentLocality?.name || 'Locality'} Community Group
                </Text>
                <View style={styles.livePresencePill}>
                  <View style={styles.greenDot} />
                  <Text style={styles.livePresenceText}>
                    {activeLocalityMembers > 0 ? `${activeLocalityMembers} Online` : 'Active'}
                  </Text>
                </View>
              </View>

              <Text style={[typography.caption, { color: colors.textSecondary, marginTop: 2 }]}>
                Verified neighborhood safety alerts, announcements & responder broadcasts.
              </Text>
            </View>
          </View>

          <View style={[styles.groupCardFooter, { borderTopColor: colors.divider }]}>
            <TouchableOpacity
              style={styles.groupFooterBtn}
              onPress={handleOpenMembersDirectory}
            >
              <Text style={[styles.groupFooterBtnText, { color: colors.primary }]}>
                👥 View Members Directory
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.openChatBtn, { backgroundColor: colors.primary }]}
              onPress={handleOpenLocalityChat}
            >
              <Text style={styles.openChatBtnText}>Enter Group Chat →</Text>
            </TouchableOpacity>
          </View>
        </AppCard>

        {/* Quick Shortcuts Row */}
        <View style={{ flexDirection: 'row', gap: 8, marginBottom: 10 }}>
          <TouchableOpacity
            style={{ flex: 1, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: 10, padding: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'center' }}
            onPress={() => navigation.navigate('NoticeBoard')}
          >
            <Text style={{ fontSize: 13, fontWeight: '700', color: colors.textPrimary }}>📢 Safety Bulletins</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={{ flex: 1, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: 10, padding: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'center' }}
            onPress={() => navigation.navigate('Notifications')}
          >
            <Text style={{ fontSize: 13, fontWeight: '700', color: colors.textPrimary }}>🔔 Notifications</Text>
          </TouchableOpacity>
        </View>

        {/* Section Header */}
        <View style={styles.sectionHeaderRow}>
          <Text style={[typography.h3, { color: colors.textPrimary }]}>Direct Messages</Text>
          <TouchableOpacity onPress={handleOpenMembersDirectory}>
            <Text style={{ fontSize: 13, color: colors.primary, fontWeight: '700' }}>
              + New Chat
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Conversations List */}
      {loading ? (
        <LoadingIndicator message="Loading direct chats..." />
      ) : (
        <FlatList
          data={conversations}
          keyExtractor={(item) => item.conversationId}
          renderItem={renderConversationItem}
          contentContainerStyle={styles.listContent}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
          ListEmptyComponent={
            <EmptyState
              title="No Direct Messages Yet"
              description="Start a private conversation with a verified neighbor, community moderator, or police officer."
              actionLabel="Find Verified Members"
              onAction={handleOpenMembersDirectory}
            />
          }
        />
      )}
    </SafeAreaView>
    </AppBackground>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  topSection: { padding: 14, paddingBottom: 6 },
  groupCard: {
    padding: 14,
    borderRadius: 12,
    borderWidth: 1.5,
    marginBottom: 14
  },
  groupIconBox: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center'
  },
  livePresencePill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#DCFCE7',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10
  },
  greenDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#16A34A',
    marginRight: 4
  },
  livePresenceText: {
    color: '#15803D',
    fontSize: 10,
    fontWeight: '700'
  },
  groupCardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#E2E8F0'
  },
  groupFooterBtn: { paddingVertical: 4 },
  groupFooterBtnText: { fontSize: 12, fontWeight: '700' },
  openChatBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 6
  },
  openChatBtnText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 6,
    marginBottom: 8
  },
  listContent: { paddingHorizontal: 14, paddingBottom: 24 },
  convCard: {
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
    marginBottom: 8
  },
  convRow: { flexDirection: 'row', alignItems: 'center' },
  avatar: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: 'center',
    justifyContent: 'center'
  },
  avatarText: { color: '#FFFFFF', fontSize: 18, fontWeight: '800' },
  nameRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  previewRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 4 },
  previewText: { fontSize: 13, flex: 1, marginRight: 8 },
  unreadBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 10,
    minWidth: 20,
    alignItems: 'center'
  },
  unreadBadgeText: { color: '#FFFFFF', fontSize: 10, fontWeight: '800' }
});

export default ConversationsListScreen;
