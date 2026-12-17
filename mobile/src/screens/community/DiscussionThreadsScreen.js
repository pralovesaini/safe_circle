import React, { useState, useEffect, useRef, useCallback } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import {
  StyleSheet,
  View,
  Text,
  FlatList,
  TextInput,
  KeyboardAvoidingView,
  Platform,
  TouchableOpacity,
  Alert,
  Modal
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSelector, useDispatch } from 'react-redux';
import { useTheme } from '../../theme/ThemeContext.js';
import { AppBackground } from '../../components/AppBackground.js';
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
  announcementReceived
} from '../../redux/slices/chatSlice.js';
import { sosApi } from '../../services/sosApi.js';
import { refreshUserProfile } from '../../redux/slices/authSlice.js';

export const DiscussionThreadsScreen = ({ navigation }) => {
  const { colors, spacing } = useTheme();
  const dispatch = useDispatch();

  const user = useSelector((state) => state.auth.user);
  const {
    groupInfo,
    messages,
    activeMemberCount,
    typingUsers,
    isLoading,
    isSending
  } = useSelector((state) => state.chat);

  const [inputText, setInputText] = useState('');
  const [selectedMessage, setSelectedMessage] = useState(null);
  const [reportModalVisible, setReportModalVisible] = useState(false);
  const [reportReason, setReportReason] = useState('');
  const [activeSosAlerts, setActiveSosAlerts] = useState([]);
  const flatListRef = useRef(null);
  const typingTimeoutRef = useRef(null);

  const localityId = user?.locality?._id || user?.locality;
  const isVerified = user?.verificationStatus === 'VERIFIED';
  const isStaff = user?.role === 'MODERATOR' || user?.role === 'POLICE_ADMIN';

  useEffect(() => {
    const loadSos = async () => {
      try {
        const list = await sosApi.getActiveSosAlerts();
        setActiveSosAlerts(Array.isArray(list) ? list : []);
      } catch (e) {}
    };
    loadSos();
    const sosTimer = setInterval(loadSos, 8000);
    return () => clearInterval(sosTimer);
  }, [localityId]);

  useFocusEffect(
    useCallback(() => {
      if (!isVerified) {
        dispatch(refreshUserProfile());
      }
    }, [isVerified, dispatch])
  );

  useEffect(() => {
    if (isVerified && localityId) {
      chatSocket.joinGroup(localityId);
    }
  }, [isVerified, localityId]);

  useEffect(() => {
    dispatch(fetchGroupInfo());
    if (localityId) {
      dispatch(fetchGroupMessages({ groupId: localityId }));
      chatSocket.joinGroup(localityId);
    }

    const unsubMsg = chatSocket.on('receive_message', (msg) => dispatch(messageReceived(msg)));
    const unsubPresence = chatSocket.on('locality_presence', (data) => dispatch(presenceReceived(data)));
    const unsubTyping = chatSocket.on('user_typing', (data) => dispatch(typingReceived(data)));
    const unsubDeleted = chatSocket.on('message_deleted', (data) => dispatch(messageDeletedReceived(data)));
    const unsubAnnounce = chatSocket.on('group_announcement', (data) => dispatch(announcementReceived(data)));

    return () => {
      unsubMsg();
      unsubPresence();
      unsubTyping();
      unsubDeleted();
      unsubAnnounce();
      if (localityId) chatSocket.leaveGroup(localityId);
    };
  }, [localityId, dispatch]);

  const handleInputChange = (text) => {
    setInputText(text);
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
      Alert.alert('Verification Required', 'Only verified citizens can post messages in the community group chat.');
      return;
    }

    try {
      chatSocket.sendTyping(localityId, false);
      setInputText('');
      await dispatch(sendChatMessage({ localityId, text: trimmed })).unwrap();
    } catch (err) {
      Alert.alert('Message Failed', String(err));
    }
  };

  const handleVerifyMe = () => {
    navigation.navigate('VideoKyc');
  };

  const handleReport = async () => {
    if (!selectedMessage || !reportReason.trim()) return;
    try {
      await dispatch(reportChatMessage({ messageId: selectedMessage._id, reason: reportReason.trim() })).unwrap();
      Alert.alert('Report Submitted', 'Community moderators have been notified.');
      setReportModalVisible(false);
      setSelectedMessage(null);
      setReportReason('');
    } catch (err) {
      Alert.alert('Report Error', String(err));
    }
  };

  const handleDelete = () => {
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
            Alert.alert('Delete Error', String(err));
          }
        }
      }
    ]);
  };

  const handleBlockUser = () => {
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
            Alert.alert('Block Error', String(err));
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
          <Text style={[styles.deletedText, { color: colors.textMuted }]}>
            [Message removed by moderation]
          </Text>
        </View>
      );
    }

    return (
      <TouchableOpacity
        activeOpacity={0.85}
        onLongPress={() => setSelectedMessage(item)}
        style={[styles.messageRow, isSelf ? styles.selfRow : styles.peerRow]}
      >
        <View
          style={[
            styles.bubble,
            isAnnouncement
              ? [styles.announcementBubble, { borderColor: colors.emergency, backgroundColor: colors.emergencyBg }]
              : isSelf
              ? [styles.selfBubble, { backgroundColor: colors.primary }]
              : [
                  styles.peerBubble,
                  { backgroundColor: colors.surfaceElevated || colors.surface, borderColor: colors.border }
                ]
          ]}
        >
          <View style={styles.bubbleHeader}>
            <Text
              style={[
                styles.senderName,
                { color: isSelf ? '#FFFFFF' : isAnnouncement ? colors.emergency : colors.primary }
              ]}
            >
              {isSelf ? 'You' : item.sender?.fullName || 'Neighbor'}
            </Text>

            {item.sender?.verificationStatus === 'VERIFIED' && (
              <Ionicons
                name="checkmark-circle"
                size={13}
                color={isSelf ? '#FFFFFF' : colors.success}
                style={{ marginRight: 4 }}
              />
            )}

            {item.sender?.role === 'MODERATOR' && (
              <View style={[styles.modPill, { backgroundColor: colors.warningBg }]}>
                <Text style={[styles.modPillText, { color: colors.warning }]}>MOD</Text>
              </View>
            )}
          </View>

          <Text style={[styles.messageText, { color: isSelf ? '#FFFFFF' : colors.textPrimary }]}>
            {item.text}
          </Text>

          <Text style={[styles.timestamp, { color: isSelf ? 'rgba(255,255,255,0.78)' : colors.textMuted }]}>
            {formatDate(item.createdAt)}
          </Text>
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <AppBackground>
      <SafeAreaView style={styles.container} edges={['bottom']}>
        {/* Top Locality Group Header */}
        <View style={[styles.headerCard, { backgroundColor: colors.surface, borderBottomColor: colors.border }]}>
          <View style={{ flex: 1, marginRight: 8 }}>
            <Text style={[styles.localityTitle, { color: colors.textPrimary }]} numberOfLines={1}>
              {groupInfo?.name || 'Locality Group Chat'}
            </Text>
            <Text style={[styles.localitySubtitle, { color: colors.textSecondary }]} numberOfLines={1}>
              {groupInfo?.areaCode || 'Ward Group'} • {groupInfo?.verifiedMemberCount || 1} Verified
            </Text>
          </View>

          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <TouchableOpacity
              style={[styles.presencePill, { backgroundColor: colors.primaryLight, borderColor: colors.border }]}
              onPress={() => navigation.navigate('GroupMembers')}
            >
              <Ionicons name="people" size={13} color={colors.primary} style={{ marginRight: 5 }} />
              <Text style={{ fontSize: 11, fontWeight: '700', color: colors.primary }}>Members</Text>
            </TouchableOpacity>

            <View style={[styles.presencePill, { backgroundColor: colors.successBg, borderColor: colors.success + '44' }]}>
              <View style={[styles.onlineDot, { backgroundColor: colors.success }]} />
              <Text style={[styles.presenceText, { color: colors.success }]}>{activeMemberCount} Live</Text>
            </View>
          </View>
        </View>

        {/* Active SOS Emergency Banner */}
        {activeSosAlerts && activeSosAlerts.length > 0 && (
          <TouchableOpacity
            style={[styles.emergencyBanner, { backgroundColor: colors.emergencyBg, borderColor: colors.emergency }]}
            onPress={() => navigation.navigate('SOSTab')}
          >
            <Ionicons name="alert-circle" size={22} color={colors.emergency} style={{ marginRight: 10 }} />
            <View style={{ flex: 1 }}>
              <Text style={{ color: colors.emergency, fontWeight: '800', fontSize: 12, letterSpacing: 0.4 }}>
                ACTIVE EMERGENCY ({activeSosAlerts[0].emergencyType})
              </Text>
              <Text style={{ color: colors.textPrimary, fontSize: 12, marginTop: 2 }} numberOfLines={1}>
                {activeSosAlerts[0].defaultMessage}
              </Text>
              <Text style={{ color: colors.textSecondary, fontSize: 11, marginTop: 2 }}>
                {activeSosAlerts[0].approximateLocation?.address || 'Near locality'} • {activeSosAlerts[0].status}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.emergency} />
          </TouchableOpacity>
        )}

        {/* Pinned Announcements */}
        {groupInfo?.pinnedAnnouncements && groupInfo.pinnedAnnouncements.length > 0 && (
          <View style={[styles.pinnedBanner, { backgroundColor: colors.primaryLight, borderColor: colors.primary + '55' }]}>
            <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 3 }}>
              <Ionicons name="pin" size={13} color={colors.primary} style={{ marginRight: 5 }} />
              <Text style={[styles.pinnedTag, { color: colors.primary }]}>PINNED ANNOUNCEMENT</Text>
            </View>
            <Text style={[styles.pinnedText, { color: colors.textPrimary }]} numberOfLines={2}>
              {groupInfo.pinnedAnnouncements[0].text}
            </Text>
          </View>
        )}

        {/* Verification Banner */}
        {!isVerified && (
          <View style={[styles.unverifiedBanner, { backgroundColor: colors.warningBg, borderColor: colors.warning + '66' }]}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.unverifiedTitle, { color: colors.warning }]}>
                {user?.verificationStatus === 'PENDING' ? 'Police Video KYC Pending' : 'Police Verified Citizens Only'}
              </Text>
              <Text style={[styles.unverifiedDesc, { color: colors.textSecondary }]}>
                {user?.verificationStatus === 'PENDING'
                  ? 'Your KYC video is being reviewed on the Police Portal.'
                  : 'Complete Video KYC for Police approval before posting in locality chat.'}
              </Text>
            </View>
            <TouchableOpacity
              style={[styles.verifyBtn, { backgroundColor: colors.primary }]}
              onPress={handleVerifyMe}
            >
              <Text style={styles.verifyBtnText}>
                {user?.verificationStatus === 'PENDING' ? 'View Status' : 'Video KYC'}
              </Text>
            </TouchableOpacity>
          </View>
        )}

        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          keyboardVerticalOffset={Platform.OS === 'ios' ? 90 : 0}
        >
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
              keyExtractor={(item, idx) => String(item._id || idx)}
              renderItem={renderMessageItem}
              contentContainerStyle={styles.listContent}
              initialNumToRender={20}
              maxToRenderPerBatch={15}
              windowSize={7}
              removeClippedSubviews={Platform.OS === 'android'}
              onContentSizeChange={() => flatListRef.current?.scrollToEnd({ animated: true })}
            />
          )}

          {typingUsers.length > 0 && (
            <View style={styles.typingRow}>
              <Text style={[styles.typingText, { color: colors.primary }]}>
                {typingUsers.map((u) => u.userName).join(', ')} {typingUsers.length === 1 ? 'is' : 'are'} typing...
              </Text>
            </View>
          )}

          <View style={[styles.composerContainer, { backgroundColor: colors.tabBarBg, borderTopColor: colors.border }]}>
            <TextInput
              style={[
                styles.composerInput,
                {
                  backgroundColor: colors.inputBg || colors.surfaceSecondary,
                  color: colors.textPrimary,
                  borderColor: colors.border
                }
              ]}
              placeholder={isVerified ? 'Share a verified safety update...' : 'Verify account to send messages...'}
              placeholderTextColor={colors.textMuted}
              value={inputText}
              onChangeText={handleInputChange}
              maxLength={500}
              multiline
              editable={isVerified && !isSending}
            />
            <TouchableOpacity
              onPress={handleSendMessage}
              disabled={!isVerified || !inputText.trim() || isSending}
              style={[
                styles.sendBtn,
                {
                  backgroundColor: isVerified && inputText.trim() ? colors.primary : colors.surfaceSecondary,
                  marginLeft: spacing.sm
                }
              ]}
            >
              <Ionicons
                name="send"
                size={16}
                color={isVerified && inputText.trim() ? '#FFFFFF' : colors.textMuted}
              />
            </TouchableOpacity>
          </View>
        </KeyboardAvoidingView>

        {selectedMessage && (
          <Modal transparent animationType="fade" visible={!!selectedMessage} onRequestClose={() => setSelectedMessage(null)}>
            <TouchableOpacity style={styles.modalOverlay} activeOpacity={1} onPress={() => setSelectedMessage(null)}>
              <View style={[styles.actionSheet, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                <Text style={[styles.actionSheetTitle, { color: colors.textPrimary }]}>Message Options</Text>

                {selectedMessage.sender?._id !== user?._id && (
                  <TouchableOpacity
                    style={[styles.actionItem, { borderBottomColor: colors.divider }]}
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
                      Direct Message {selectedMessage.sender?.fullName}
                    </Text>
                  </TouchableOpacity>
                )}

                <TouchableOpacity
                  style={[styles.actionItem, { borderBottomColor: colors.divider }]}
                  onPress={() => setReportModalVisible(true)}
                >
                  <Text style={[styles.actionText, { color: colors.warning }]}>Report Spam / Abuse</Text>
                </TouchableOpacity>

                {selectedMessage.sender?._id !== user?._id && (
                  <TouchableOpacity style={[styles.actionItem, { borderBottomColor: colors.divider }]} onPress={handleBlockUser}>
                    <Text style={[styles.actionText, { color: colors.emergency }]}>
                      Block {selectedMessage.sender?.fullName}
                    </Text>
                  </TouchableOpacity>
                )}

                {(selectedMessage.sender?._id === user?._id || isStaff) && (
                  <TouchableOpacity style={[styles.actionItem, { borderBottomColor: colors.divider }]} onPress={handleDelete}>
                    <Text style={[styles.actionText, { color: colors.emergency }]}>Delete Message</Text>
                  </TouchableOpacity>
                )}

                <TouchableOpacity style={[styles.actionItem, styles.cancelItem]} onPress={() => setSelectedMessage(null)}>
                  <Text style={[styles.actionText, { color: colors.textSecondary }]}>Cancel</Text>
                </TouchableOpacity>
              </View>
            </TouchableOpacity>
          </Modal>
        )}

        {reportModalVisible && (
          <Modal transparent animationType="slide" visible={!!reportModalVisible} onRequestClose={() => setReportModalVisible(false)}>
            <View style={[styles.modalOverlay, { justifyContent: 'center' }]}>
              <View style={[styles.reportCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                <Text style={[styles.reportTitle, { color: colors.textPrimary }]}>Report Message</Text>
                <Text style={[styles.reportDesc, { color: colors.textSecondary }]}>
                  Describe why this message violates community safety standards.
                </Text>

                <AppInput
                  placeholder="Reason for report..."
                  value={reportReason}
                  onChangeText={setReportReason}
                  multiline
                  numberOfLines={3}
                />

                <View style={styles.reportButtonsRow}>
                  <AppButton title="Cancel" variant="outline" size="sm" onPress={() => setReportModalVisible(false)} />
                  <AppButton title="Submit Report" variant="danger" size="sm" onPress={handleReport} disabled={!reportReason.trim()} />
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
    paddingVertical: 5,
    borderRadius: 14,
    borderWidth: 1
  },
  onlineDot: { width: 7, height: 7, borderRadius: 3.5, marginRight: 5 },
  presenceText: { fontSize: 11, fontWeight: '700' },
  emergencyBanner: {
    margin: 12,
    marginBottom: 4,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1.2,
    flexDirection: 'row',
    alignItems: 'center'
  },
  pinnedBanner: { margin: 12, marginBottom: 4, padding: 12, borderRadius: 14, borderWidth: 1 },
  pinnedTag: { fontSize: 11, fontWeight: '800' },
  pinnedText: { fontSize: 13, fontWeight: '500' },
  unverifiedBanner: {
    margin: 12,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center'
  },
  unverifiedTitle: { fontSize: 13, fontWeight: '800' },
  unverifiedDesc: { fontSize: 11, marginTop: 2 },
  verifyBtn: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
    marginLeft: 10
  },
  verifyBtnText: { color: '#FFFFFF', fontWeight: '700', fontSize: 12 },
  listContent: { paddingHorizontal: 14, paddingVertical: 12 },
  messageRow: { marginVertical: 4, flexDirection: 'row' },
  selfRow: { justifyContent: 'flex-end' },
  peerRow: { justifyContent: 'flex-start' },
  bubble: { maxWidth: '82%', borderRadius: 18, paddingHorizontal: 14, paddingVertical: 10 },
  selfBubble: { borderBottomRightRadius: 4 },
  peerBubble: { borderBottomLeftRadius: 4, borderWidth: 1 },
  announcementBubble: { borderWidth: 1.5 },
  bubbleHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: 4 },
  senderName: { fontSize: 12, fontWeight: '700', marginRight: 5 },
  modPill: { paddingHorizontal: 6, paddingVertical: 1, borderRadius: 6 },
  modPillText: { fontSize: 9, fontWeight: '800' },
  messageText: { fontSize: 14, lineHeight: 20 },
  timestamp: { fontSize: 10, alignSelf: 'flex-end', marginTop: 4 },
  deletedBubble: { padding: 9, borderRadius: 10, marginVertical: 4, alignSelf: 'center' },
  deletedText: { fontSize: 12, fontStyle: 'italic' },
  typingRow: { paddingHorizontal: 16, paddingVertical: 4 },
  typingText: { fontSize: 12, fontStyle: 'italic' },
  composerContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderTopWidth: 1
  },
  composerInput: {
    flex: 1,
    minHeight: 40,
    maxHeight: 110,
    borderWidth: 1,
    borderRadius: 22,
    paddingHorizontal: 15,
    paddingVertical: 8,
    fontSize: 14
  },
  sendBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center'
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
    justifyContent: 'flex-end'
  },
  actionSheet: {
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderTopWidth: 1,
    padding: 20
  },
  actionSheetTitle: { fontSize: 16, fontWeight: '700', marginBottom: 12, textAlign: 'center' },
  actionItem: { paddingVertical: 14, borderBottomWidth: StyleSheet.hairlineWidth },
  actionText: { fontSize: 15, fontWeight: '600', textAlign: 'center' },
  cancelItem: { borderBottomWidth: 0, marginTop: 4 },
  reportCard: {
    margin: 20,
    padding: 20,
    borderRadius: 18,
    borderWidth: 1,
    alignSelf: 'center',
    width: '90%'
  },
  reportTitle: { fontSize: 18, fontWeight: '700', marginBottom: 8 },
  reportDesc: { fontSize: 13, marginBottom: 14 },
  reportButtonsRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 14 }
});

export default DiscussionThreadsScreen;
