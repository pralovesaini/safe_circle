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
import { LinearGradient } from 'expo-linear-gradient';
import { useSelector } from 'react-redux';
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
  const { colors, typography } = useTheme();
  const currentUser = useSelector((state) => state.auth.user);
  const currentLocality = useSelector(
    (state) => state.locality.currentLocality || state.locality.selectedLocality || state.auth.user?.locality
  );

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

  useEffect(() => {
    chatSocket.connect();

    const unsubLocalityPresence = chatSocket.on('locality_presence', (data) => {
      if (data?.activeMemberCount !== undefined) {
        setActiveLocalityMembers(data.activeMemberCount);
      }
    });

    const unsubDirectMsg = chatSocket.on('receive_direct_message', () => fetchConversations());
    const unsubSentMsg = chatSocket.on('direct_message_sent', () => fetchConversations());
    const unsubRead = chatSocket.on('direct_messages_read', () => fetchConversations());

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

  const handleOpenLocalityChat = () => navigation.navigate('DiscussionThreads');
  const handleOpenMembersDirectory = () => navigation.navigate('GroupMembers');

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

  const renderConversationItem = ({ item }) => {
    const peer = item.user;
    if (!peer) return null;
    const isUnread = item.unreadCount > 0;

    return (
      <TouchableOpacity activeOpacity={0.75} onPress={() => handleOpenDirectChat(item)}>
        <AppCard
          style={[
            styles.convCard,
            {
              backgroundColor: isUnread ? colors.surfaceElevated || colors.surface : colors.surface,
              borderColor: isUnread ? colors.primary : colors.border
            }
          ]}
        >
          <View style={styles.convRow}>
            <LinearGradient
              colors={colors.gradientPrimary || ['#F46484', '#C81938']}
              style={styles.avatar}
            >
              <Text style={styles.avatarText}>
                {peer.fullName ? peer.fullName[0].toUpperCase() : '?'}
              </Text>
            </LinearGradient>

            <View style={{ flex: 1, marginLeft: 12 }}>
              <View style={styles.nameRow}>
                <View style={{ flexDirection: 'row', alignItems: 'center', flex: 1, marginRight: 8 }}>
                  <Text
                    style={[
                      typography.subtitle,
                      {
                        color: colors.textPrimary,
                        fontWeight: isUnread ? '800' : '700'
                      }
                    ]}
                    numberOfLines={1}
                  >
                    {peer.fullName}
                  </Text>
                  {peer.verificationStatus === 'VERIFIED' && (
                    <Ionicons name="checkmark-circle" size={14} color={colors.success} style={{ marginLeft: 5 }} />
                  )}
                  {peer.role === 'POLICE_ADMIN' && (
                    <Ionicons name="shield-half" size={14} color={colors.info} style={{ marginLeft: 4 }} />
                  )}
                  {peer.role === 'MODERATOR' && (
                    <Ionicons name="ribbon" size={14} color={colors.warning} style={{ marginLeft: 4 }} />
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

                {isUnread ? (
                  <View style={[styles.unreadBadge, { backgroundColor: colors.primary }]}>
                    <Text style={styles.unreadBadgeText}>{item.unreadCount}</Text>
                  </View>
                ) : (
                  <Ionicons name="chevron-forward" size={15} color={colors.textMuted} />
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
        <View style={styles.topSection}>
          {/* Featured Locality Community Group Banner */}
          <TouchableOpacity activeOpacity={0.9} onPress={handleOpenLocalityChat}>
            <LinearGradient
              colors={colors.gradientCard || ['#2D151E', '#1F1117']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={[styles.groupCard, { borderColor: colors.primary + '55' }]}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <LinearGradient
                  colors={colors.gradientPrimary || ['#F46484', '#C81938']}
                  style={styles.groupIconBox}
                >
                  <Ionicons name="shield-checkmark" size={24} color="#FFFFFF" />
                </LinearGradient>

                <View style={{ flex: 1, marginLeft: 12 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                    <Text
                      style={[typography.h3, { color: colors.textPrimary, flex: 1, marginRight: 8 }]}
                      numberOfLines={1}
                    >
                      {currentLocality?.name || 'Locality'} Circle
                    </Text>
                    <View
                      style={[
                        styles.livePresencePill,
                        { backgroundColor: colors.successBg, borderColor: colors.success + '44' }
                      ]}
                    >
                      <View style={[styles.greenDot, { backgroundColor: colors.success }]} />
                      <Text style={[styles.livePresenceText, { color: colors.success }]}>
                        {activeLocalityMembers > 0 ? `${activeLocalityMembers} Online` : 'Active'}
                      </Text>
                    </View>
                  </View>

                  <Text style={[typography.caption, { color: colors.textSecondary, marginTop: 3, lineHeight: 17 }]}>
                    Verified neighborhood safety alerts, ward updates & responder broadcasts.
                  </Text>
                </View>
              </View>

              <View style={[styles.groupCardFooter, { borderTopColor: colors.divider }]}>
                <TouchableOpacity
                  style={styles.groupFooterBtn}
                  onPress={handleOpenMembersDirectory}
                  activeOpacity={0.75}
                >
                  <Ionicons name="people-outline" size={16} color={colors.primary} style={{ marginRight: 6 }} />
                  <Text style={[styles.groupFooterBtnText, { color: colors.primary }]}>
                    Members Directory
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity onPress={handleOpenLocalityChat} activeOpacity={0.85}>
                  <LinearGradient
                    colors={colors.gradientPrimary || ['#F46484', '#C81938']}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 0 }}
                    style={styles.openChatBtn}
                  >
                    <Text style={styles.openChatBtnText}>Open Chat</Text>
                    <Ionicons name="arrow-forward" size={14} color="#FFFFFF" style={{ marginLeft: 5 }} />
                  </LinearGradient>
                </TouchableOpacity>
              </View>
            </LinearGradient>
          </TouchableOpacity>

          {/* Clean Themed Shortcuts Row */}
          <View style={styles.shortcutsRow}>
            <TouchableOpacity
              style={[styles.shortcutBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
              onPress={() => navigation.navigate('NoticeBoard')}
              activeOpacity={0.75}
            >
              <View style={[styles.shortcutIconWrap, { backgroundColor: colors.primaryLight }]}>
                <Ionicons name="megaphone-outline" size={16} color={colors.primary} />
              </View>
              <Text style={[styles.shortcutText, { color: colors.textPrimary }]}>Safety Bulletins</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.shortcutBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
              onPress={() => navigation.navigate('Notifications')}
              activeOpacity={0.75}
            >
              <View style={[styles.shortcutIconWrap, { backgroundColor: colors.primaryLight }]}>
                <Ionicons name="notifications-outline" size={16} color={colors.primary} />
              </View>
              <Text style={[styles.shortcutText, { color: colors.textPrimary }]}>Alert Feed</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.sectionHeaderRow}>
            <Text style={[typography.h3, { color: colors.textPrimary }]}>Direct Messages</Text>
            <TouchableOpacity onPress={handleOpenMembersDirectory} style={styles.newChatPill}>
              <Ionicons name="add-circle-outline" size={16} color={colors.primary} style={{ marginRight: 4 }} />
              <Text style={{ fontSize: 13, color: colors.primary, fontWeight: '700' }}>New Chat</Text>
            </TouchableOpacity>
          </View>
        </View>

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
                icon="💬"
                title="No Direct Messages Yet"
                description="Start a secure 1-to-1 chat with a verified neighbor, moderator, or police responder."
                actionLabel="Browse Verified Members"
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
    padding: 15,
    borderRadius: 18,
    borderWidth: 1.2,
    marginBottom: 12
  },
  groupIconBox: {
    width: 48,
    height: 48,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center'
  },
  livePresencePill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 12,
    borderWidth: 1
  },
  greenDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    marginRight: 5
  },
  livePresenceText: {
    fontSize: 10,
    fontWeight: '800'
  },
  groupCardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth
  },
  groupFooterBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 4
  },
  groupFooterBtnText: { fontSize: 13, fontWeight: '700' },
  openChatBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 12
  },
  openChatBtnText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  shortcutsRow: { flexDirection: 'row', gap: 10, marginBottom: 14 },
  shortcutBtn: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 14,
    paddingVertical: 10,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center'
  },
  shortcutIconWrap: {
    width: 28,
    height: 28,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 8
  },
  shortcutText: { fontSize: 13, fontWeight: '700' },
  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8
  },
  newChatPill: { flexDirection: 'row', alignItems: 'center' },
  listContent: { paddingHorizontal: 14, paddingBottom: 28, flexGrow: 1 },
  convCard: {
    padding: 13,
    borderRadius: 16,
    borderWidth: 1,
    marginBottom: 10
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
