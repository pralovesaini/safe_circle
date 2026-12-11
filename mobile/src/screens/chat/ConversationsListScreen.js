import React, { useState, useEffect, useCallback, useRef } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  StyleSheet,
  View,
  Text,
  FlatList,
  TouchableOpacity,
  RefreshControl,
  Alert
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useSelector, useDispatch } from 'react-redux';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../theme/ThemeContext.js';
import { AppBackground } from '../../components/AppBackground.js';
import { AppCard } from '../../components/AppCard.js';
import { LoadingIndicator } from '../../components/LoadingIndicator.js';
import chatApi from '../../services/chatApi.js';
import chatSocket from '../../services/chatSocket.js';
import { fetchDirectConversations, setChatRequestsCache } from '../../redux/slices/chatSlice.js';
import { formatDate } from '../../utils/formatters.js';

export const ConversationsListScreen = ({ navigation }) => {
  const { colors, typography } = useTheme();
  const dispatch = useDispatch();
  const currentUser = useSelector((state) => state.auth.user);
  const unreadChatUsersCount = useSelector((state) => state.chat.unreadChatUsersCount || 0);
  const cachedConversations = useSelector((state) => state.chat.conversations || []);
  const cachedRequests = useSelector((state) => state.chat.directRequests || { incoming: [], outgoing: [] });
  const currentLocality = useSelector(
    (state) => state.locality.currentLocality || state.locality.selectedLocality || state.auth.user?.locality
  );
  const localityId = currentLocality?._id || currentLocality;

  const [incomingRequests, setIncomingRequests] = useState(cachedRequests.incoming);
  const [outgoingRequests, setOutgoingRequests] = useState(cachedRequests.outgoing);
  const [activeDmTab, setActiveDmTab] = useState('CHATS');
  const [processingRequestId, setProcessingRequestId] = useState(null);
  const [activeVerifiedMembers, setActiveVerifiedMembers] = useState([]);
  const [loading, setLoading] = useState(cachedConversations.length === 0);
  const [refreshing, setRefreshing] = useState(false);
  const [activeLocalityMembers, setActiveLocalityMembers] = useState(0);

  const conversations = cachedConversations;
  const socketFetchTimerRef = useRef(null);

  const fetchData = useCallback(async () => {
    try {
      const [convResult, membersRes, reqRes] = await Promise.all([
        dispatch(fetchDirectConversations()).unwrap().catch(() => null),
        localityId ? chatApi.getLocalityMembers(localityId).catch(() => null) : Promise.resolve(null),
        chatApi.getChatRequests().catch(() => null)
      ]);

      const reqData = reqRes?.data?.data || reqRes?.data || reqRes;
      if (reqData) {
        const inc = Array.isArray(reqData.incoming) ? reqData.incoming : [];
        const out = Array.isArray(reqData.outgoing) ? reqData.outgoing : [];
        setIncomingRequests(inc);
        setOutgoingRequests(out);
        dispatch(setChatRequestsCache({ incoming: inc, outgoing: out }));
      }

      const memData = membersRes?.data?.data || membersRes?.data || membersRes;
      const allMembers = Array.isArray(memData?.members) ? memData.members : [];
      const activeList = allMembers.filter(
        (m) =>
          String(m._id) !== String(currentUser?._id) &&
          m.verificationStatus === 'VERIFIED' &&
          (m.isOnline || m.locationSharing?.isEnabled)
      );
      setActiveVerifiedMembers(activeList);
    } catch (err) {
      console.warn('[ConversationsListScreen] Fetch error:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [localityId, currentUser?._id, dispatch]);

  const scheduleFetchData = useCallback(() => {
    if (socketFetchTimerRef.current) clearTimeout(socketFetchTimerRef.current);
    socketFetchTimerRef.current = setTimeout(() => {
      fetchData();
    }, 500);
  }, [fetchData]);

  useEffect(() => {
    fetchData();
    const unsubscribeFocus = navigation.addListener('focus', () => {
      fetchData();
    });
    return unsubscribeFocus;
  }, [fetchData, navigation]);

  useEffect(() => {
    chatSocket.connect();

    const unsubLocalityPresence = chatSocket.on('locality_presence', (data) => {
      if (data?.activeMemberCount !== undefined) {
        setActiveLocalityMembers(data.activeMemberCount);
      }
      scheduleFetchData();
    });

    const unsubDirectMsg = chatSocket.on('receive_direct_message', scheduleFetchData);
    const unsubSentMsg = chatSocket.on('direct_message_sent', scheduleFetchData);
    const unsubRead = chatSocket.on('direct_messages_read', scheduleFetchData);
    const unsubEdited = chatSocket.on('direct_message_edited', scheduleFetchData);
    const unsubReqReceived = chatSocket.on('chat_request_received', scheduleFetchData);
    const unsubReqUpdated = chatSocket.on('chat_request_updated', scheduleFetchData);

    return () => {
      if (socketFetchTimerRef.current) clearTimeout(socketFetchTimerRef.current);
      unsubLocalityPresence();
      unsubDirectMsg();
      unsubSentMsg();
      unsubRead();
      unsubEdited();
      unsubReqReceived();
      unsubReqUpdated();
    };
  }, [scheduleFetchData]);

  const onRefresh = () => {
    setRefreshing(true);
    fetchData();
  };

  const handleAcceptRequest = async (reqItem) => {
    const peer = reqItem?.requester;
    if (!peer?._id || processingRequestId) return;
    try {
      setProcessingRequestId(reqItem._id);
      await chatApi.acceptChatRequest(peer._id);
      await fetchData();
      setActiveDmTab('CHATS');
      navigation.navigate('DirectChat', {
        recipientId: peer._id,
        recipientName: peer.fullName || 'Neighbor',
        recipientRole: peer.role || 'CITIZEN',
        recipientVerification: peer.verificationStatus || 'UNVERIFIED'
      });
    } catch (err) {
      console.warn('[ConversationsListScreen] Accept request error:', err);
    } finally {
      setProcessingRequestId(null);
    }
  };

  const handleRejectRequest = async (reqItem) => {
    const peer = reqItem?.requester;
    if (!peer?._id || processingRequestId) return;
    try {
      setProcessingRequestId(reqItem._id);
      await chatApi.rejectChatRequest(peer._id);
      await fetchData();
    } catch (err) {
      console.warn('[ConversationsListScreen] Reject request error:', err);
    } finally {
      setProcessingRequestId(null);
    }
  };

  const renderRequestItem = ({ item }) => {
    const isOutgoing = item._direction === 'OUTGOING';
    const peerUser = (isOutgoing ? item.recipient : item.requester) || {};
    const isBusy = processingRequestId === item._id;
    return (
      <AppCard style={[styles.requestCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <TouchableOpacity
          activeOpacity={0.8}
          onPress={() =>
            navigation.navigate('DirectChat', {
              recipientId: peerUser._id,
              recipientName: peerUser.fullName || 'Neighbor',
              recipientRole: peerUser.role || 'CITIZEN',
              recipientVerification: peerUser.verificationStatus || 'UNVERIFIED'
            })
          }
          style={{ flexDirection: 'row', alignItems: 'center' }}
        >
          <LinearGradient
            colors={colors.gradientPrimary || ['#CA2851', '#FF6766']}
            style={styles.onlineAvatar}
          >
            <Text style={styles.onlineAvatarText}>
              {peerUser.fullName ? peerUser.fullName[0].toUpperCase() : '?'}
            </Text>
          </LinearGradient>
          <View style={{ flex: 1, marginLeft: 12 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', flex: 1, marginRight: 8 }}>
                <Text style={[typography.subtitle, { color: colors.textPrimary }]} numberOfLines={1}>
                  {peerUser.fullName || 'SafeCircle Member'}
                </Text>
                {peerUser.verificationStatus === 'VERIFIED' && (
                  <Ionicons name="checkmark-circle" size={14} color={colors.success} style={{ marginLeft: 5 }} />
                )}
              </View>
              <View
                style={[
                  styles.reqDirectionPill,
                  { backgroundColor: isOutgoing ? colors.warningBg : colors.primaryLight }
                ]}
              >
                <Text
                  style={{
                    fontSize: 10,
                    color: isOutgoing ? colors.warning : colors.primary,
                    fontWeight: '700'
                  }}
                >
                  {isOutgoing ? 'Sent • Pending' : 'Incoming'}
                </Text>
              </View>
            </View>
            <Text style={[typography.caption, { color: colors.textSecondary, marginTop: 3 }]} numberOfLines={2}>
              {item.introMessage
                ? `"${item.introMessage}"`
                : isOutgoing
                ? 'Waiting for acceptance before messaging'
                : 'Wants to send you a direct message'}
            </Text>
          </View>
        </TouchableOpacity>

        {!isOutgoing && (
          <View style={styles.requestActionsRow}>
            <TouchableOpacity
              disabled={isBusy}
              onPress={() => handleRejectRequest(item)}
              style={[
                styles.requestDeclineBtn,
                { borderColor: colors.border, backgroundColor: colors.surfaceSecondary }
              ]}
            >
              <Text style={[typography.buttonSmall, { color: colors.textSecondary }]}>
                Decline
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              disabled={isBusy}
              onPress={() => handleAcceptRequest(item)}
              activeOpacity={0.85}
              style={{ flex: 1 }}
            >
              <LinearGradient
                colors={colors.gradientPrimary || ['#CA2851', '#FF6766']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={styles.requestAcceptBtn}
              >
                <Text style={[typography.buttonSmall, { color: '#FFFFFF' }]}>
                  {isBusy ? 'Saving...' : 'Accept'}
                </Text>
              </LinearGradient>
            </TouchableOpacity>
          </View>
        )}
      </AppCard>
    );
  };

  const renderRequestsEmpty = () => (
    <View style={{ paddingTop: 12 }}>
      <AppCard style={[styles.noOnlineCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <View style={[styles.shortcutIconWrap, { backgroundColor: colors.primaryLight, marginRight: 12 }]}>
            <Ionicons name="mail-open-outline" size={18} color={colors.primary} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[typography.subtitle, { color: colors.textPrimary }]}>
              No Pending Message Requests
            </Text>
            <Text style={[typography.caption, { color: colors.textSecondary, marginTop: 2 }]}>
              New incoming or sent chat requests appear here cleanly.
            </Text>
          </View>
        </View>
      </AppCard>
    </View>
  );

  const handleOpenLocalityChat = () => navigation.navigate('DiscussionThreads');
  const handleOpenMembersDirectory = () => navigation.navigate('GroupMembers');

  const handleOpenDirectChatWithPeer = (peer) => {
    if (!peer?._id) return;
    navigation.navigate('DirectChat', {
      recipientId: peer._id,
      recipientName: peer.fullName,
      recipientRole: peer.role,
      recipientVerification: peer.verificationStatus
    });
  };

  const handleUnfriendPeer = (peer) => {
    if (!peer?._id) return;
    Alert.alert(
      'Unfriend User',
      `Remove ${peer.fullName || 'this user'} from your friends? Direct messages will pause until a new request is accepted.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Unfriend',
          style: 'destructive',
          onPress: async () => {
            try {
              await chatApi.unfriendUser(peer._id);
              await fetchData();
            } catch (err) {
              Alert.alert('Error', err?.response?.data?.message || err.message || 'Could not unfriend user.');
            }
          }
        }
      ]
    );
  };

  const renderConversationItem = ({ item }) => {
    const peer = item.otherUser || item.user;
    if (!peer) return null;
    const isUnread = item.unreadCount > 0;
    const isFriend = item.isFriend !== false;

    return (
      <TouchableOpacity
        activeOpacity={0.75}
        onPress={() => handleOpenDirectChatWithPeer(peer)}
        onLongPress={() => isFriend && handleUnfriendPeer(peer)}
      >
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
              colors={colors.gradientPrimary || ['#CA2851', '#FF6766']}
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
                  {!isFriend && (
                    <View style={[styles.unfriendedPill, { backgroundColor: colors.warningBg }]}>
                      <Text style={[styles.unfriendedPillText, { color: colors.warning }]}>Unfriended</Text>
                    </View>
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
                  <View style={[styles.unreadBadge, { backgroundColor: '#EF4444' }]}>
                    <Text style={styles.unreadBadgeText}>{item.unreadCount}</Text>
                  </View>
                ) : (
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    {isFriend && (
                      <TouchableOpacity
                        onPress={() => handleUnfriendPeer(peer)}
                        style={styles.unfriendBtn}
                        accessibilityLabel={`Unfriend ${peer.fullName || 'friend'}`}
                        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                      >
                        <Ionicons name="person-remove-outline" size={14} color={colors.textMuted} />
                      </TouchableOpacity>
                    )}
                    <Ionicons name="chevron-forward" size={15} color={colors.textMuted} />
                  </View>
                )}
              </View>
            </View>
          </View>
        </AppCard>
      </TouchableOpacity>
    );
  };

  const renderOnlineMembersSection = () => (
    <View style={styles.onlineSection}>
      <View style={styles.onlineHeaderRow}>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <View style={[styles.greenDot, { backgroundColor: colors.success }]} />
          <Text style={[typography.subtitle, { color: colors.textPrimary, fontWeight: '700' }]}>
            Active & Online Verified Members
          </Text>
        </View>
        <TouchableOpacity onPress={handleOpenMembersDirectory}>
          <Text style={{ fontSize: 12, color: colors.primary, fontWeight: '700' }}>All Members ›</Text>
        </TouchableOpacity>
      </View>

      {activeVerifiedMembers.length > 0 ? (
        activeVerifiedMembers.map((member) => (
          <TouchableOpacity
            key={member._id}
            activeOpacity={0.8}
            onPress={() => handleOpenDirectChatWithPeer(member)}
          >
            <AppCard style={[styles.onlineMemberCard, { borderColor: colors.success + '44' }]}>
              <View style={styles.convRow}>
                <View style={{ position: 'relative' }}>
                  <LinearGradient
                    colors={colors.gradientPrimary || ['#CA2851', '#FF6766']}
                    style={styles.onlineAvatar}
                  >
                    <Text style={styles.onlineAvatarText}>
                      {member.fullName ? member.fullName[0].toUpperCase() : '?'}
                    </Text>
                  </LinearGradient>
                  <View style={[styles.avatarOnlineDot, { backgroundColor: colors.success, borderColor: colors.surface }]} />
                </View>

                <View style={{ flex: 1, marginLeft: 12 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                    <Text style={[typography.subtitle, { color: colors.textPrimary, fontWeight: '700' }]} numberOfLines={1}>
                      {member.fullName}
                    </Text>
                    <Ionicons name="checkmark-circle" size={14} color={colors.success} style={{ marginLeft: 5 }} />
                  </View>
                  <Text style={[typography.caption, { color: colors.success, marginTop: 2, fontWeight: '600' }]}>
                    {member.isOnline ? 'Online Now' : 'Active Live GPS'} •{' '}
                    {member.role === 'POLICE_ADMIN'
                      ? 'Police Admin'
                      : member.role === 'MODERATOR'
                      ? 'Moderator'
                      : 'Verified Neighbor'}
                  </Text>
                </View>

                <View style={[styles.messageNowBtn, { backgroundColor: colors.primary }]}>
                  <Ionicons name="chatbubble-outline" size={13} color="#FFFFFF" style={{ marginRight: 4 }} />
                  <Text style={styles.messageNowText}>Chat</Text>
                </View>
              </View>
            </AppCard>
          </TouchableOpacity>
        ))
      ) : (
        <AppCard style={styles.noOnlineCard}>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Ionicons name="radio-outline" size={20} color={colors.textMuted} style={{ marginRight: 10 }} />
            <View style={{ flex: 1 }}>
              <Text style={[typography.subtitle, { color: colors.textPrimary, fontSize: 13 }]}>
                No Verified Neighbors Currently Online
              </Text>
              <Text style={[typography.caption, { color: colors.textSecondary, marginTop: 2 }]}>
                Verified neighbors who are online or sharing live location appear here automatically.
              </Text>
            </View>
          </View>
        </AppCard>
      )}
    </View>
  );

  return (
    <AppBackground>
      <SafeAreaView style={styles.container} edges={['bottom']}>
        <View style={styles.topSection}>
          {/* Featured Locality Community Group Banner */}
          <TouchableOpacity activeOpacity={0.9} onPress={handleOpenLocalityChat}>
            <LinearGradient
              colors={colors.gradientCard || ['#FFFFFF', '#FFF8F2']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={[styles.groupCard, { borderColor: colors.primary + '55' }]}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <LinearGradient
                  colors={colors.gradientPrimary || ['#CA2851', '#FF6766']}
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
                        {activeVerifiedMembers.length > 0
                          ? `${activeVerifiedMembers.length} Online`
                          : activeLocalityMembers > 0
                          ? `${activeLocalityMembers} Online`
                          : 'Active'}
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
                    colors={colors.gradientPrimary || ['#CA2851', '#FF6766']}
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
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Text style={[typography.h3, { color: colors.textPrimary }]}>Direct Messages</Text>
              {unreadChatUsersCount > 0 && (
                <View style={{ backgroundColor: '#EF4444', borderRadius: 10, paddingHorizontal: 8, paddingVertical: 2 }}>
                  <Text style={{ color: '#FFFFFF', fontSize: 11, fontWeight: '800' }}>
                    {unreadChatUsersCount} New
                  </Text>
                </View>
              )}
            </View>
            <TouchableOpacity onPress={handleOpenMembersDirectory} style={styles.newChatPill}>
              <Ionicons name="add-circle-outline" size={16} color={colors.primary} style={{ marginRight: 4 }} />
              <Text style={{ fontSize: 13, color: colors.primary, fontWeight: '700' }}>New Chat</Text>
            </TouchableOpacity>
          </View>

          <View
            style={[
              styles.dmSegmentRow,
              {
                backgroundColor: colors.surfaceSecondary,
                borderColor: colors.border
              }
            ]}
          >
            <TouchableOpacity
              onPress={() => setActiveDmTab('CHATS')}
              activeOpacity={0.85}
              style={{ flex: 1 }}
            >
              {activeDmTab === 'CHATS' ? (
                <LinearGradient
                  colors={colors.gradientPrimary || ['#CA2851', '#FF6766']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={styles.dmSegmentBtn}
                >
                  <Ionicons name="chatbubbles-outline" size={14} color="#FFFFFF" />
                  <Text style={[typography.buttonSmall, { color: '#FFFFFF' }]}>
                    Chats ({conversations.length})
                  </Text>
                </LinearGradient>
              ) : (
                <View style={styles.dmSegmentBtn}>
                  <Ionicons name="chatbubbles-outline" size={14} color={colors.textSecondary} />
                  <Text style={[typography.buttonSmall, { color: colors.textSecondary }]}>
                    Chats ({conversations.length})
                  </Text>
                </View>
              )}
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => setActiveDmTab('REQUESTS')}
              activeOpacity={0.85}
              style={{ flex: 1 }}
            >
              {activeDmTab === 'REQUESTS' ? (
                <LinearGradient
                  colors={colors.gradientPrimary || ['#CA2851', '#FF6766']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={styles.dmSegmentBtn}
                >
                  <Ionicons name="person-add-outline" size={14} color="#FFFFFF" />
                  <Text style={[typography.buttonSmall, { color: '#FFFFFF' }]}>
                    Requests
                  </Text>
                  {incomingRequests.length > 0 && (
                    <View style={[styles.dmSegmentBadge, { backgroundColor: 'rgba(255,255,255,0.28)' }]}>
                      <Text style={[typography.label, { color: '#FFFFFF', fontSize: 11 }]}>
                        {incomingRequests.length}
                      </Text>
                    </View>
                  )}
                </LinearGradient>
              ) : (
                <View style={styles.dmSegmentBtn}>
                  <Ionicons name="person-add-outline" size={14} color={colors.textSecondary} />
                  <Text style={[typography.buttonSmall, { color: colors.textSecondary }]}>
                    Requests
                  </Text>
                  {incomingRequests.length > 0 && (
                    <View style={[styles.dmSegmentBadge, { backgroundColor: colors.primary }]}>
                      <Text style={[typography.label, { color: '#FFFFFF', fontSize: 11 }]}>
                        {incomingRequests.length}
                      </Text>
                    </View>
                  )}
                </View>
              )}
            </TouchableOpacity>
          </View>
        </View>

        {loading && conversations.length === 0 && incomingRequests.length === 0 ? (
          <LoadingIndicator message="Loading direct chats & online members..." />
        ) : activeDmTab === 'REQUESTS' ? (
          <FlatList
            data={[
              ...incomingRequests.map((r) => ({ ...r, _direction: 'INCOMING' })),
              ...outgoingRequests.map((r) => ({ ...r, _direction: 'OUTGOING' }))
            ]}
            keyExtractor={(item) => `${item._direction}-${item._id}`}
            renderItem={renderRequestItem}
            contentContainerStyle={styles.listContent}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
            ListEmptyComponent={renderRequestsEmpty()}
          />
        ) : (
          <FlatList
            data={conversations}
            keyExtractor={(item) => item.conversationId}
            renderItem={renderConversationItem}
            contentContainerStyle={styles.listContent}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
            ListFooterComponent={conversations.length > 0 ? renderOnlineMembersSection() : null}
            ListEmptyComponent={renderOnlineMembersSection()}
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
    width: 7,
    height: 7,
    borderRadius: 3.5,
    marginRight: 6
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
  unreadBadgeText: { color: '#FFFFFF', fontSize: 10, fontWeight: '800' },
  onlineSection: {
    marginTop: 6
  },
  onlineHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10
  },
  onlineMemberCard: {
    padding: 12,
    borderRadius: 16,
    borderWidth: 1,
    marginBottom: 8
  },
  onlineAvatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center'
  },
  onlineAvatarText: { color: '#FFFFFF', fontSize: 16, fontWeight: '800' },
  avatarOnlineDot: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    width: 11,
    height: 11,
    borderRadius: 6,
    borderWidth: 2
  },
  messageNowBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 10
  },
  messageNowText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  noOnlineCard: {
    padding: 14,
    borderRadius: 16
  },
  dmSegmentRow: {
    flexDirection: 'row',
    borderRadius: 14,
    borderWidth: 1,
    padding: 4,
    marginBottom: 8,
    gap: 6
  },
  dmSegmentBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 9,
    paddingHorizontal: 10,
    borderRadius: 10,
    gap: 6
  },
  dmSegmentBadge: {
    borderRadius: 10,
    minWidth: 20,
    height: 20,
    paddingHorizontal: 6,
    alignItems: 'center',
    justifyContent: 'center'
  },
  requestCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    marginBottom: 10
  },
  reqDirectionPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8
  },
  requestActionsRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 12
  },
  requestDeclineBtn: {
    flex: 1,
    borderRadius: 12,
    borderWidth: 1,
    paddingVertical: 10,
    alignItems: 'center',
    justifyContent: 'center'
  },
  requestAcceptBtn: {
    borderRadius: 12,
    paddingVertical: 10,
    alignItems: 'center',
    justifyContent: 'center'
  },
  unfriendedPill: {
    marginLeft: 6,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 8
  },
  unfriendedPillText: {
    fontSize: 10,
    fontWeight: '700'
  },
  unfriendBtn: {
    padding: 4,
    borderRadius: 8
  }
});

export default ConversationsListScreen;
