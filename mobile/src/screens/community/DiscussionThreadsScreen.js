import React, { useState, useEffect, useRef } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  StyleSheet,
  View,
  Text,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  TouchableOpacity,
  Alert,
  Modal
} from 'react-native';
import { useSelector, useDispatch } from 'react-redux';
import { useTheme } from '../../theme/ThemeContext.js';
import { AppBackground } from '../../components/AppBackground.js';
import { AppCard } from '../../components/AppCard.js';
import { AppInput } from '../../components/AppInput.js';
import { AppButton } from '../../components/AppButton.js';
import { LoadingIndicator } from '../../components/LoadingIndicator.js';
import { EmptyState } from '../../components/EmptyState.js';
import { formatDate } from '../../utils/formatters.js';
import chatSocket from '../../services/chatSocket.js';
import {
  fetchGroupInfo,
  fetchGroupMessages,
  sendChatMessage,
  reportChatMessage,
  deleteChatMessage,
  blockChatUser,
  messageReceived,
  presenceReceived,
  typingReceived,
  messageDeletedReceived,
  announcementReceived,
  clearChatError
} from '../../redux/slices/chatSlice.js';
import { simulateVerifyAccount } from '../../redux/slices/authSlice.js';
import { sosApi } from '../../services/sosApi.js';

export const DiscussionThreadsScreen = ({ navigation, route }) => {
  const { colors, typography, spacing, isDark } = useTheme();
  const dispatch = useDispatch();

  const user = useSelector((state) => state.auth.user);
  const {
    groupInfo,
    messages,
    activeMemberCount,
    typingUsers,
    isLoading,
    isSending,
    error
  } = useSelector((state) => state.chat);

  const [inputText, setInputText] = useState('');
  const [selectedMessage, setSelectedMessage] = useState(null);
  const [reportModalVisible, setReportModalVisible] = useState(null);
  const [reportReason, setReportReason] = useState('');
  const [activeSosAlerts, setActiveSosAlerts] = useState([]);
  const flatListRef = useRef(null);
  const typingTimeoutRef = useRef(null);

  const localityId = user?.locality?._id || user?.locality;
  const isVerified = user?.verificationStatus === 'VERIFIED';
  const isStaff = user?.role === 'MODERATOR' || user?.role === 'POLICE_ADMIN';

  useEffect(() => {
    // Poll active SOS alerts in locality
    const loadSos = async () => {
      try {
        const list = await sosApi.getActiveSosAlerts();
        setActiveSosAlerts(list);
      } catch (e) {}
    };
    loadSos();
    const sosTimer = setInterval(loadSos, 8000);
    return () => clearInterval(sosTimer);
  }, [localityId]);

  useEffect(() => {
    dispatch(fetchGroupInfo());
    if (localityId) {
      dispatch(fetchGroupMessages({ groupId: localityId }));
      chatSocket.joinGroup(localityId);
    }

    // Subscribe to Socket.IO real-time events
    const unsubMsg = chatSocket.on('receive_message', (msg) => {
      dispatch(messageReceived(msg));
    });
    const unsubPresence = chatSocket.on('locality_presence', (data) => {
      dispatch(presenceReceived(data));
    });
    const unsubTyping = chatSocket.on('user_typing', (data) => {
      dispatch(typingReceived(data));
    });
    const unsubDeleted = chatSocket.on('message_deleted', (data) => {
      dispatch(messageDeletedReceived(data));
    });
    const unsubAnnounce = chatSocket.on('group_announcement', (data) => {
      dispatch(announcementReceived(data));
    });

    return () => {
      unsubMsg();
      unsubPresence();
      unsubTyping();
      unsubDeleted();
      unsubAnnounce();
      if (localityId) {
        chatSocket.leaveGroup(localityId);
      }
    };
  }, [localityId, dispatch]);

  const handleInputChange = (text) => {
    setInputText(text);

    // Broadcast typing indicator
    if (localityId && isVerified) {
      chatSocket.sendTyping(localityId, true);
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
      typingTimeoutRef.current = setTimeout(() => {
        chatSocket.sendTyping(localityId, false);
      }, 2000);
    }
  };

  const handleSendMessage = async () => {
    const trimmed = inputText.trim();
    if (!trimmed || !localityId) return;

    if (!isVerified) {
      Alert.alert(
        'Verification Required',
        'Only verified citizens can post messages in the community group chat.'
      );
      return;
    }

    try {
      chatSocket.sendTyping(localityId, false);
      setInputText('');
      await dispatch(sendChatMessage({ localityId, text: trimmed })).unwrap();
    } catch (err) {
      Alert.alert('Message Failed', err);
    }
  };

  const handleVerifyMe = async () => {
    if (!user?._id) return;
    try {
      await dispatch(simulateVerifyAccount({ userId: user._id, status: 'VERIFIED' })).unwrap();
      Alert.alert('Account Verified', 'Your citizen account is now verified! You can participate in the chat.');
      dispatch(fetchGroupInfo());
      if (localityId) {
        dispatch(fetchGroupMessages({ groupId: localityId }));
        chatSocket.joinGroup(localityId);
      }
    } catch (err) {
      Alert.alert('Verification Error', err);
    }
  };

  const handleActionMenu = (item) => {
    setSelectedMessage(item);
  };

  const handleReport = async () => {
    if (!selectedMessage || !reportReason.trim()) return;
    try {
      await dispatch(
        reportChatMessage({ messageId: selectedMessage._id, reason: reportReason.trim() })
      ).unwrap();
      Alert.alert('Report Submitted', 'Thank you. Community moderators have been notified.');
      setReportModalVisible(false);
      setSelectedMessage(null);
      setReportReason('');
    } catch (err) {
      Alert.alert('Report Error', err);
    }
  };

  const handleDelete = async () => {
    if (!selectedMessage) return;
    Alert.alert('Delete Message', 'Are you sure you want to remove this message?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await dispatch(deleteChatMessage({ messageId: selectedMessage._id })).unwrap();
            setSelectedMessage(null);
          } catch (err) {
            Alert.alert('Delete Error', err);
          }
        }
      }
    ]);
  };

  const handleBlockUser = async () => {
    if (!selectedMessage?.sender?._id) return;
    const senderName = selectedMessage.sender.fullName || 'this user';
    Alert.alert('Block User', `Hide all future messages from ${senderName}?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Block',
        style: 'destructive',
        onPress: async () => {
          try {
            await dispatch(blockChatUser(selectedMessage.sender._id)).unwrap();
            setSelectedMessage(null);
            Alert.alert('User Blocked', `${senderName} is now blocked in your chat.`);
          } catch (err) {
            Alert.alert('Block Error', err);
          }
        }
      }
    ]);
  };

  const renderMessageItem = ({ item }) => {
    const isSelf = item.sender?._id?.toString() === user?._id?.toString();
    const isAnnouncement = item.messageType === 'ANNOUNCEMENT' || item.isPinned;

    if (item.isDeleted) {
      return (
        <View style={[styles.deletedBubble, { backgroundColor: colors.surfaceSecondary }]}>
          <Text style={[styles.deletedText, { color: colors.textSecondary }]}>
            🚫 [This message was removed]
          </Text>
        </View>
      );
    }

    return (
      <TouchableOpacity
        activeOpacity={0.85}
        onLongPress={() => handleActionMenu(item)}
        style={[
          styles.messageRow,
          isSelf ? styles.selfRow : styles.peerRow
        ]}
      >
        <View
          style={[
            styles.bubble,
            isAnnouncement
              ? [styles.announcementBubble, { borderColor: colors.emergency, backgroundColor: isDark ? '#3B151E' : '#FFEBEE' }]
              : isSelf
              ? [styles.selfBubble, { backgroundColor: colors.primary }]
              : [styles.peerBubble, { backgroundColor: colors.surface, borderColor: colors.border }]
          ]}
        >
          {/* Header */}
          <View style={styles.bubbleHeader}>
            <Text
              style={[
                styles.senderName,
                { color: isSelf ? '#FFFFFF' : isAnnouncement ? colors.emergency : colors.textPrimary }
              ]}
            >
              {isSelf ? 'You' : item.sender?.fullName || 'Neighbor'}
            </Text>

            {item.sender?.verificationStatus === 'VERIFIED' && (
              <View style={[styles.verifiedPill, { backgroundColor: isSelf ? 'rgba(255,255,255,0.25)' : '#DCFCE7' }]}>
                <Text style={[styles.verifiedPillText, { color: isSelf ? '#FFFFFF' : '#15803D' }]}>
                  ✓ Verified
                </Text>
              </View>
            )}

            {item.sender?.role === 'MODERATOR' && (
              <View style={[styles.modPill, { backgroundColor: '#FEF3C7' }]}>
                <Text style={styles.modPillText}>Moderator</Text>
              </View>
            )}
          </View>

          {/* Body */}
          <Text
            style={[
              styles.messageText,
              { color: isSelf ? '#FFFFFF' : colors.textPrimary }
            ]}
          >
            {item.text}
          </Text>

          {/* Timestamp */}
          <Text
            style={[
              styles.timestamp,
              { color: isSelf ? 'rgba(255,255,255,0.7)' : colors.textSecondary }
            ]}
          >
            {formatDate(item.createdAt)}
          </Text>
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <AppBackground>
      <SafeAreaView style={styles.container} edges={['bottom']}>
      {/* Top Header Card */}
      <View style={[styles.headerCard, { backgroundColor: colors.surface, borderBottomColor: colors.border }]}>
        <View style={{ flex: 1 }}>
          <Text style={[styles.localityTitle, { color: colors.textPrimary }]}>
            {groupInfo?.name || 'Locality Group Chat'}
          </Text>
          <Text style={[styles.localitySubtitle, { color: colors.textSecondary }]}>
            {groupInfo?.areaCode || 'Ward Group'} • {groupInfo?.verifiedMemberCount || 1} Verified Members
          </Text>
        </View>

        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <TouchableOpacity
            style={[styles.presencePill, { backgroundColor: '#EFF6FF', borderColor: '#BFDBFE' }]}
            onPress={() => navigation.navigate('GroupMembers')}
          >
            <Text style={{ fontSize: 11, fontWeight: '700', color: colors.primary }}>👥 Members</Text>
          </TouchableOpacity>

          <View style={[styles.presencePill, { backgroundColor: '#DCFCE7', borderColor: '#86EFAC' }]}>
            <View style={styles.onlineDot} />
            <Text style={styles.presenceText}>{activeMemberCount} Active</Text>
          </View>
        </View>
      </View>

      {/* Active SOS Emergency Banner (Part 4) */}
      {activeSosAlerts && activeSosAlerts.length > 0 && (
        <TouchableOpacity
          style={[styles.emergencyBanner, { backgroundColor: isDark ? '#450A0A' : '#FEF2F2', borderColor: '#DC2626' }]}
          onPress={() => navigation.navigate('SOSTab')}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Text style={{ fontSize: 20, marginRight: 8 }}>🚨</Text>
            <View style={{ flex: 1 }}>
              <Text style={{ color: '#DC2626', fontWeight: '900', fontSize: 13, letterSpacing: 0.5 }}>
                ACTIVE EMERGENCY ALERT ({activeSosAlerts[0].emergencyType})
              </Text>
              <Text style={{ color: isDark ? '#FECACA' : '#991B1B', fontSize: 12, marginTop: 2 }} numberOfLines={1}>
                {activeSosAlerts[0].defaultMessage}
              </Text>
              <Text style={{ color: '#7F1D1D', fontSize: 11, marginTop: 2 }}>
                📍 {activeSosAlerts[0].approximateLocation?.address || 'Near locality'} • Status: {activeSosAlerts[0].status}
              </Text>
            </View>
            <Text style={{ color: '#DC2626', fontWeight: '800', fontSize: 12, marginLeft: 6 }}>View ›</Text>
          </View>
        </TouchableOpacity>
      )}

      {/* Pinned Announcements */}
      {groupInfo?.pinnedAnnouncements && groupInfo.pinnedAnnouncements.length > 0 && (
        <View style={[styles.pinnedBanner, { backgroundColor: isDark ? '#1E293B' : '#EFF6FF', borderColor: colors.primary }]}>
          <Text style={[styles.pinnedTag, { color: colors.primary }]}>📌 PINNED ANNOUNCEMENT</Text>
          <Text style={[styles.pinnedText, { color: colors.textPrimary }]} numberOfLines={2}>
            {groupInfo.pinnedAnnouncements[0].text}
          </Text>
        </View>
      )}

      {/* Verification Guardrail Banner */}
      {!isVerified && (
        <View style={[styles.unverifiedBanner, { backgroundColor: isDark ? '#451A03' : '#FEF3C7', borderColor: '#F59E0B' }]}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.unverifiedTitle, { color: '#B45309' }]}>
              🔒 Restricted to Verified Citizens
            </Text>
            <Text style={[styles.unverifiedDesc, { color: isDark ? '#FDE68A' : '#78350F' }]}>
              To prevent trolling & spam, only verified locality members can participate.
            </Text>
          </View>
          <TouchableOpacity style={styles.verifyBtn} onPress={handleVerifyMe}>
            <Text style={styles.verifyBtnText}>Verify Now</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Message List */}
      {isLoading && messages.length === 0 ? (
        <LoadingIndicator message="Connecting to verified locality chat..." />
      ) : messages.length === 0 ? (
        <EmptyState
          icon="💬"
          title="No Messages Yet"
          description="Be the first verified neighbor to share a safety update or start a discussion."
        />
      ) : (
        <FlatList
          ref={flatListRef}
          data={messages}
          keyExtractor={(item) => item._id || String(Math.random())}
          renderItem={renderMessageItem}
          contentContainerStyle={styles.listContent}
          onContentSizeChange={() => flatListRef.current?.scrollToEnd({ animated: true })}
        />
      )}

      {/* Typing Indicator */}
      {typingUsers.length > 0 && (
        <View style={styles.typingRow}>
          <Text style={[styles.typingText, { color: colors.textSecondary }]}>
            ✍️ {typingUsers.map((u) => u.userName).join(', ')} {typingUsers.length === 1 ? 'is' : 'are'} typing...
          </Text>
        </View>
      )}

      {/* Input Composer */}
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 90 : 0}
      >
        <View style={[styles.composerContainer, { backgroundColor: colors.surface, borderTopColor: colors.border }]}>
          <View style={{ flex: 1, marginRight: spacing.sm }}>
            <AppInput
              placeholder={isVerified ? 'Share a verified safety update...' : 'Verification required to send...'}
              value={inputText}
              onChangeText={handleInputChange}
              maxLength={500}
              editable={isVerified && !isSending}
              containerStyle={{ marginBottom: 0 }}
            />
          </View>
          <AppButton
            title="Send"
            onPress={handleSendMessage}
            disabled={!isVerified || !inputText.trim() || isSending}
            loading={isSending}
            size="sm"
          />
        </View>
      </KeyboardAvoidingView>

      {/* Message Options Modal */}
      {selectedMessage && (
        <Modal transparent animationType="fade" visible={!!selectedMessage} onRequestClose={() => setSelectedMessage(null)}>
          <TouchableOpacity style={styles.modalOverlay} activeOpacity={1} onPress={() => setSelectedMessage(null)}>
            <View style={[styles.actionSheet, { backgroundColor: colors.surface }]}>
              <Text style={[styles.actionSheetTitle, { color: colors.textPrimary }]}>Message Options</Text>

              {/* Direct Message User */}
              {selectedMessage.sender?._id !== user?._id && (
                <TouchableOpacity
                  style={styles.actionItem}
                  onPress={() => {
                    const peer = selectedMessage.sender;
                    setSelectedMessage(null);
                    navigation.navigate('DirectChat', {
                      recipientId: peer._id,
                      recipientName: peer.fullName,
                      recipientRole: peer.role,
                      recipientVerification: peer.verificationStatus
                    });
                  }}
                >
                  <Text style={[styles.actionText, { color: colors.primary }]}>
                    💬 Direct Message {selectedMessage.sender?.fullName}
                  </Text>
                </TouchableOpacity>
              )}

              {/* Report Message */}
              <TouchableOpacity
                style={styles.actionItem}
                onPress={() => {
                  setReportModalVisible(true);
                }}
              >
                <Text style={[styles.actionText, { color: colors.warning }]}>⚠️ Report Spam / Abuse</Text>
              </TouchableOpacity>

              {/* Block User */}
              {selectedMessage.sender?._id !== user?._id && (
                <TouchableOpacity style={styles.actionItem} onPress={handleBlockUser}>
                  <Text style={[styles.actionText, { color: colors.emergency }]}>🚫 Block {selectedMessage.sender?.fullName}</Text>
                </TouchableOpacity>
              )}

              {/* Delete Message (if author or staff) */}
              {(selectedMessage.sender?._id === user?._id || isStaff) && (
                <TouchableOpacity style={styles.actionItem} onPress={handleDelete}>
                  <Text style={[styles.actionText, { color: colors.emergency }]}>🗑️ Delete Message</Text>
                </TouchableOpacity>
              )}

              <TouchableOpacity style={[styles.actionItem, styles.cancelItem]} onPress={() => setSelectedMessage(null)}>
                <Text style={[styles.actionText, { color: colors.textSecondary }]}>Cancel</Text>
              </TouchableOpacity>
            </View>
          </TouchableOpacity>
        </Modal>
      )}

      {/* Report Reason Prompt Modal */}
      {reportModalVisible && (
        <Modal transparent animationType="slide" visible={!!reportModalVisible} onRequestClose={() => setReportModalVisible(false)}>
          <View style={styles.modalOverlay}>
            <View style={[styles.reportCard, { backgroundColor: colors.surface }]}>
              <Text style={[styles.reportTitle, { color: colors.textPrimary }]}>Report Message</Text>
              <Text style={[styles.reportDesc, { color: colors.textSecondary }]}>
                Please describe why this message violates community safety standards (e.g., spam, scam, harassment).
              </Text>

              <AppInput
                placeholder="Reason for report..."
                value={reportReason}
                onChangeText={setReportReason}
                multiline
                numberOfLines={3}
              />

              <View style={styles.reportButtonsRow}>
                <AppButton title="Cancel" variant="outline" onPress={() => setReportModalVisible(false)} />
                <AppButton title="Submit Report" variant="danger" onPress={handleReport} disabled={!reportReason.trim()} />
              </View>
            </View>
          </View>
        </Modal>
      )}
    </SafeAreaView>
    </AppBackground>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  headerCard: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center'
  },
  localityTitle: { fontSize: 16, fontWeight: '700' },
  localitySubtitle: { fontSize: 12, marginTop: 2 },
  presencePill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 14,
    borderWidth: 1
  },
  onlineDot: { width: 7, height: 7, borderRadius: 3.5, backgroundColor: '#16A34A', marginRight: 5 },
  presenceText: { fontSize: 11, fontWeight: '600', color: '#15803D' },
  emergencyBanner: { margin: 12, marginBottom: 4, padding: 12, borderRadius: 8, borderWidth: 1.5 },
  pinnedBanner: { margin: 12, marginBottom: 4, padding: 10, borderRadius: 8, borderWidth: 1 },
  pinnedTag: { fontSize: 11, fontWeight: '800', marginBottom: 2 },
  pinnedText: { fontSize: 13, fontWeight: '500' },
  unverifiedBanner: {
    margin: 12,
    padding: 12,
    borderRadius: 8,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center'
  },
  unverifiedTitle: { fontSize: 13, fontWeight: '700' },
  unverifiedDesc: { fontSize: 11, marginTop: 2 },
  verifyBtn: {
    backgroundColor: '#D97706',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 6,
    marginLeft: 8
  },
  verifyBtnText: { color: '#FFFFFF', fontWeight: '700', fontSize: 12 },
  listContent: { paddingHorizontal: 12, paddingVertical: 10 },
  messageRow: { marginVertical: 4, flexDirection: 'row' },
  selfRow: { justifyContent: 'flex-end' },
  peerRow: { justifyContent: 'flex-start' },
  bubble: { maxWidth: '82%', borderRadius: 14, padding: 10 },
  selfBubble: { borderBottomRightRadius: 2 },
  peerBubble: { borderBottomLeftRadius: 2, borderWidth: 1 },
  announcementBubble: { borderWidth: 1.5 },
  bubbleHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: 4 },
  senderName: { fontSize: 12, fontWeight: '700', marginRight: 6 },
  verifiedPill: { paddingHorizontal: 5, paddingVertical: 1, borderRadius: 4, marginRight: 4 },
  verifiedPillText: { fontSize: 9, fontWeight: '700' },
  modPill: { paddingHorizontal: 5, paddingVertical: 1, borderRadius: 4 },
  modPillText: { fontSize: 9, fontWeight: '800', color: '#92400E' },
  messageText: { fontSize: 14, lineHeight: 19 },
  timestamp: { fontSize: 10, alignSelf: 'flex-end', marginTop: 4 },
  deletedBubble: { padding: 8, borderRadius: 8, marginVertical: 4, alignSelf: 'center' },
  deletedText: { fontSize: 12, fontStyle: 'italic' },
  typingRow: { paddingHorizontal: 16, paddingVertical: 4 },
  typingText: { fontSize: 12, fontStyle: 'italic' },
  composerContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderTopWidth: 1
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end'
  },
  actionSheet: {
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    padding: 20
  },
  actionSheetTitle: { fontSize: 16, fontWeight: '700', marginBottom: 12, textAlign: 'center' },
  actionItem: { paddingVertical: 14, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#E2E8F0' },
  actionText: { fontSize: 15, fontWeight: '600', textAlign: 'center' },
  cancelItem: { borderBottomWidth: 0, marginTop: 4 },
  reportCard: { margin: 20, padding: 20, borderRadius: 14, alignSelf: 'center', width: '90%' },
  reportTitle: { fontSize: 18, fontWeight: '700', marginBottom: 8 },
  reportDesc: { fontSize: 13, marginBottom: 14 },
  reportButtonsRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 14 }
});

export default DiscussionThreadsScreen;
