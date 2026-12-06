import React, { useState, useEffect, useRef, useCallback } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  StyleSheet,
  View,
  Text,
  FlatList,
  TextInput,
  TouchableOpacity,
  KeyboardAvoidingView,
  Platform,
  Alert,
  Modal,
  Linking
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useSelector, useDispatch } from 'react-redux';
import { useTheme } from '../../theme/ThemeContext.js';
import { AppBackground } from '../../components/AppBackground.js';
import { LoadingIndicator } from '../../components/LoadingIndicator.js';
import { EmptyState } from '../../components/EmptyState.js';
import chatApi from '../../services/chatApi.js';
import chatSocket from '../../services/chatSocket.js';
import { directConversationRead, fetchDirectConversations } from '../../redux/slices/chatSlice.js';
import { locationService } from '../../services/locationService.js';
import { formatDate } from '../../utils/formatters.js';

export const DirectChatScreen = ({ navigation, route }) => {
  const { colors, typography } = useTheme();
  const dispatch = useDispatch();
  const currentUser = useSelector((state) => state.auth.user);

  const {
    recipientId,
    recipientName = 'User',
    recipientRole = 'CITIZEN',
    recipientVerification = 'UNVERIFIED'
  } = route?.params || {};

  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [inputText, setInputText] = useState('');
  const [sending, setSending] = useState(false);
  const [isPeerTyping, setIsPeerTyping] = useState(false);
  const [menuVisible, setMenuVisible] = useState(false);

  const flatListRef = useRef(null);
  const typingTimeoutRef = useRef(null);

  const fetchHistory = useCallback(async () => {
    try {
      if (!recipientId) return;
      const res = await chatApi.getDirectMessages(recipientId, { limit: 50 });
      const data = res?.data?.data || res?.data || res;
      setMessages(Array.isArray(data?.messages) ? data.messages : []);
      dispatch(directConversationRead(recipientId));
      chatSocket.markDirectRead(recipientId);
      chatApi.markDirectMessagesRead(recipientId).catch(() => {});
      dispatch(fetchDirectConversations());
    } catch (err) {
      console.warn('[DirectChatScreen] Fetch error:', err);
    } finally {
      setLoading(false);
    }
  }, [recipientId]);

  useEffect(() => {
    fetchHistory();
  }, [fetchHistory]);

  useEffect(() => {
    const unsubReceive = chatSocket.on('receive_direct_message', (newMsg) => {
      if (
        (newMsg.sender?._id === recipientId && newMsg.recipient?._id === currentUser?._id) ||
        (newMsg.sender === recipientId && newMsg.recipient === currentUser?._id)
      ) {
        setMessages((prev) => (prev.some((m) => m._id === newMsg._id) ? prev : [...prev, newMsg]));
        dispatch(directConversationRead(recipientId));
        chatSocket.markDirectRead(recipientId);
        chatApi.markDirectMessagesRead(recipientId).catch(() => {});
      }
    });

    const unsubSent = chatSocket.on('direct_message_sent', (sentMsg) => {
      setMessages((prev) => (prev.some((m) => m._id === sentMsg._id) ? prev : [...prev, sentMsg]));
    });

    const unsubTyping = chatSocket.on('direct_typing', (data) => {
      if (data.senderId === recipientId) {
        setIsPeerTyping(!!data.isTyping);
      }
    });

    const unsubRead = chatSocket.on('direct_messages_read', (data) => {
      if (data.readBy === recipientId) {
        setMessages((prev) =>
          prev.map((m) =>
            m.sender?._id === currentUser?._id || m.sender === currentUser?._id
              ? { ...m, status: 'READ', readAt: data.readAt }
              : m
          )
        );
      }
    });

    return () => {
      unsubReceive();
      unsubSent();
      unsubTyping();
      unsubRead();
    };
  }, [recipientId, currentUser]);

  const handleInputChange = (text) => {
    setInputText(text);
    chatSocket.sendDirectTyping(recipientId, true);
    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    typingTimeoutRef.current = setTimeout(() => {
      chatSocket.sendDirectTyping(recipientId, false);
    }, 2000);
  };

  const handleSend = async () => {
    const textToSend = inputText.trim();
    if (!textToSend || sending) return;

    try {
      setSending(true);
      setInputText('');
      chatSocket.sendDirectTyping(recipientId, false);

      try {
        const deliveredMsg = await chatSocket.sendDirectMessage(recipientId, textToSend);
        setMessages((prev) => (prev.some((m) => m._id === deliveredMsg._id) ? prev : [...prev, deliveredMsg]));
      } catch (socketErr) {
        const res = await chatApi.sendDirectMessage(recipientId, textToSend);
        const savedMsg = res?.data?.data?.message || res?.data?.message;
        if (savedMsg) {
          setMessages((prev) => (prev.some((m) => m._id === savedMsg._id) ? prev : [...prev, savedMsg]));
        }
      }
    } catch (err) {
      Alert.alert('Send Failed', err.message || 'Could not send message.');
    } finally {
      setSending(false);
    }
  };

  const handleShareLocationPin = async () => {
    setMenuVisible(false);
    try {
      const pos = await locationService.getCurrentPosition({ allowIpFallback: true });
      const locText = `📍 My Live Location Pin: https://www.google.com/maps?q=${pos.latitude},${pos.longitude} (${pos.localityName || 'Nearby'})`;
      try {
        const msg = await chatSocket.sendDirectMessage(recipientId, locText);
        setMessages((prev) => (prev.some((m) => m._id === msg._id) ? prev : [...prev, msg]));
      } catch (socketErr) {
        const res = await chatApi.sendDirectMessage(recipientId, locText);
        const savedMsg = res?.data?.message || res?.message;
        if (savedMsg) {
          setMessages((prev) => (prev.some((m) => m._id === savedMsg._id) ? prev : [...prev, savedMsg]));
        }
      }
    } catch (err) {
      Alert.alert('Location Error', err?.message || 'Unable to retrieve current GPS coordinates.');
    }
  };

  const handleBlockUser = async () => {
    setMenuVisible(false);
    Alert.alert(
      'Block User',
      `Are you sure you want to block ${recipientName}? You will not receive any further messages from them.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Block',
          style: 'destructive',
          onPress: async () => {
            try {
              await chatApi.blockUser(recipientId);
              Alert.alert('Blocked', `${recipientName} has been blocked.`);
              navigation.goBack();
            } catch (e) {
              Alert.alert('Error', e.message || 'Failed to block user.');
            }
          }
        }
      ]
    );
  };

  const renderStatusCheckmarks = (item, isMe) => {
    if (!isMe) return null;
    if (item.status === 'READ') {
      return <Ionicons name="checkmark-done" size={14} color="#E0F2FE" style={{ marginLeft: 4 }} />;
    }
    return (
      <Ionicons
        name={item.status === 'DELIVERED' ? 'checkmark-done' : 'checkmark'}
        size={13}
        color="rgba(255,255,255,0.75)"
        style={{ marginLeft: 4 }}
      />
    );
  };

  const getRoleSubtitle = () => {
    if (isPeerTyping) return 'typing...';
    if (recipientRole === 'POLICE_ADMIN') return 'Police Dispatch Responder';
    if (recipientRole === 'MODERATOR') return 'Community Moderator';
    if (recipientVerification === 'VERIFIED') return 'Verified Neighbor';
    return 'SafeCircle Member';
  };

  const formatBubbleTime = (ts) => {
    if (!ts) return '';
    try {
      return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    } catch {
      return formatDate(ts);
    }
  };

  const renderMessage = ({ item, index }) => {
    const senderId = String(item.sender?._id || item.sender || '');
    const myId = String(currentUser?._id || '');
    const isMe = Boolean(myId && senderId === myId);
    const prevSender = String(messages[index - 1]?.sender?._id || messages[index - 1]?.sender || '');
    const nextSender = String(messages[index + 1]?.sender?._id || messages[index + 1]?.sender || '');
    const isSamePrev = Boolean(index > 0 && prevSender === senderId);
    const isSameNext = Boolean(index < messages.length - 1 && nextSender === senderId);
    const urlMatch = item.text?.match(/https?:\/\/[^\s]+/);
    const timeLabel = formatBubbleTime(item.createdAt);

    const bubbleRadiusStyle = isMe
      ? {
          borderTopLeftRadius: 20,
          borderTopRightRadius: isSamePrev ? 8 : 20,
          borderBottomLeftRadius: 20,
          borderBottomRightRadius: isSameNext ? 8 : 6
        }
      : {
          borderTopLeftRadius: isSamePrev ? 8 : 20,
          borderTopRightRadius: 20,
          borderBottomLeftRadius: isSameNext ? 8 : 6,
          borderBottomRightRadius: 20
        };

    const bubbleInner = (
      <>
        <Text style={[styles.messageText, { color: isMe ? '#FFFFFF' : colors.textPrimary }]}>
          {item.text}
        </Text>

        {urlMatch && (
          <TouchableOpacity
            style={[
              styles.mapLinkPill,
              { backgroundColor: isMe ? 'rgba(255,255,255,0.2)' : colors.primaryLight }
            ]}
            onPress={() => Linking.openURL(urlMatch[0]).catch(() => {})}
          >
            <Ionicons name="map-outline" size={13} color={isMe ? '#FFFFFF' : colors.primary} style={{ marginRight: 5 }} />
            <Text style={{ fontSize: 12, fontWeight: '700', color: isMe ? '#FFFFFF' : colors.primary }}>
              Open Location in Maps ›
            </Text>
          </TouchableOpacity>
        )}

        <View style={styles.bubbleFooter}>
          <Text style={[styles.timeText, { color: isMe ? 'rgba(255,255,255,0.8)' : colors.textMuted }]}>
            {timeLabel}
          </Text>
          {renderStatusCheckmarks(item, isMe)}
        </View>
      </>
    );

    return (
      <View
        style={[
          styles.messageRow,
          isMe ? styles.selfRow : styles.peerRow,
          { marginTop: isSamePrev ? 2 : 10, marginBottom: 1 }
        ]}
      >
        {isMe ? (
          <LinearGradient
            colors={colors.gradientPrimary || ['#F46484', '#C81938']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={[styles.bubble, bubbleRadiusStyle]}
          >
            {bubbleInner}
          </LinearGradient>
        ) : (
          <View
            style={[
              styles.bubble,
              bubbleRadiusStyle,
              {
                backgroundColor: colors.surfaceElevated || colors.surface,
                borderColor: colors.border,
                borderWidth: 1
              }
            ]}
          >
            {bubbleInner}
          </View>
        )}
      </View>
    );
  };

  return (
    <AppBackground>
      <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
        {/* Header Bar */}
        <View style={[styles.headerBar, { backgroundColor: colors.tabBarBg, borderBottomColor: colors.border }]}>
          <TouchableOpacity
            style={[styles.circleActionBtn, { backgroundColor: colors.surfaceSecondary, borderColor: colors.border }]}
            onPress={() => navigation.goBack()}
            accessibilityLabel="Back"
          >
            <Ionicons name="arrow-back" size={19} color={colors.textPrimary} />
          </TouchableOpacity>

          <LinearGradient colors={colors.gradientPrimary || ['#F46484', '#C81938']} style={styles.headerAvatar}>
            <Text style={styles.headerAvatarText}>
              {recipientName ? recipientName[0].toUpperCase() : '?'}
            </Text>
          </LinearGradient>

          <View style={styles.headerTitleBox}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Text style={[typography.subtitle, { color: colors.textPrimary, fontWeight: '800', fontSize: 16 }]} numberOfLines={1}>
                {recipientName}
              </Text>
              {recipientVerification === 'VERIFIED' && (
                <Ionicons name="checkmark-circle" size={15} color={colors.success} style={{ marginLeft: 5 }} />
              )}
            </View>
            <Text
              style={[
                typography.caption,
                {
                  color: isPeerTyping
                    ? colors.primary
                    : recipientRole === 'POLICE_ADMIN'
                    ? colors.info
                    : colors.textSecondary,
                  fontWeight: '600',
                  marginTop: 1
                }
              ]}
            >
              {getRoleSubtitle()}
            </Text>
          </View>

          <TouchableOpacity
            style={[styles.circleActionBtn, { backgroundColor: colors.surfaceSecondary, borderColor: colors.border }]}
            onPress={() => setMenuVisible(true)}
            accessibilityLabel="Chat options"
          >
            <Ionicons name="ellipsis-vertical" size={18} color={colors.textPrimary} />
          </TouchableOpacity>
        </View>

        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          keyboardVerticalOffset={Platform.OS === 'ios' ? 10 : 0}
        >
          {loading ? (
            <LoadingIndicator message="Loading conversation history..." />
          ) : (
            <FlatList
              ref={flatListRef}
              data={messages}
              keyExtractor={(item, idx) => String(item._id || idx)}
              renderItem={renderMessage}
              contentContainerStyle={[styles.listContent, messages.length === 0 && { flexGrow: 1, justifyContent: 'center' }]}
              onContentSizeChange={() => flatListRef.current?.scrollToEnd({ animated: true })}
              ListHeaderComponent={
                messages.length > 0 ? (
                  <View style={[styles.securityBanner, { backgroundColor: colors.surfaceSecondary, borderColor: colors.border }]}>
                    <Ionicons name="lock-closed" size={12} color={colors.primary} style={{ marginRight: 6 }} />
                    <Text style={{ fontSize: 11, color: colors.textSecondary, fontWeight: '600' }}>
                      Private SafeCircle Chat • Share GPS pin anytime
                    </Text>
                  </View>
                ) : null
              }
              ListEmptyComponent={
                <EmptyState
                  icon="🔒"
                  title="Secure 1-to-1 Chat"
                  description={`Send a direct message to ${recipientName}. All messages are transmitted securely.`}
                />
              }
            />
          )}

          {isPeerTyping && (
            <View style={styles.typingBox}>
              <Text style={{ fontSize: 12, fontStyle: 'italic', color: colors.primary }}>
                {recipientName} is typing...
              </Text>
            </View>
          )}

          {/* Sleek Floating Pill Composer */}
          <View style={[styles.composerBox, { backgroundColor: colors.tabBarBg, borderTopColor: colors.border }]}>
            <TouchableOpacity
              style={[styles.attachBtn, { backgroundColor: colors.primaryLight, borderColor: colors.primary + '33', borderWidth: 1 }]}
              onPress={handleShareLocationPin}
              accessibilityLabel="Share live GPS pin"
            >
              <Ionicons name="location" size={19} color={colors.primary} />
            </TouchableOpacity>

            <TextInput
              style={[
                styles.inputField,
                {
                  backgroundColor: colors.inputBg || colors.surfaceSecondary,
                  color: colors.textPrimary,
                  borderColor: colors.border
                }
              ]}
              placeholder="Message..."
              placeholderTextColor={colors.textMuted}
              value={inputText}
              onChangeText={handleInputChange}
              multiline
              maxLength={1000}
            />

            <TouchableOpacity
              onPress={handleSend}
              disabled={!inputText.trim() || sending}
              accessibilityLabel="Send message"
            >
              {inputText.trim() ? (
                <LinearGradient
                  colors={colors.gradientPrimary || ['#F46484', '#C81938']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={styles.sendBtn}
                >
                  <Ionicons name="send" size={16} color="#FFFFFF" />
                </LinearGradient>
              ) : (
                <View style={[styles.sendBtn, { backgroundColor: colors.surfaceSecondary, borderColor: colors.border, borderWidth: 1 }]}>
                  <Ionicons name="send" size={16} color={colors.textMuted} />
                </View>
              )}
            </TouchableOpacity>
          </View>
        </KeyboardAvoidingView>

        <Modal visible={menuVisible} transparent animationType="fade" onRequestClose={() => setMenuVisible(false)}>
          <TouchableOpacity style={styles.modalOverlay} activeOpacity={1} onPress={() => setMenuVisible(false)}>
            <View style={[styles.menuSheet, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <TouchableOpacity
                style={[styles.menuItem, { borderBottomColor: colors.divider }]}
                onPress={handleShareLocationPin}
              >
                <Ionicons name="location-outline" size={18} color={colors.primary} style={{ marginRight: 10 }} />
                <Text style={[styles.menuText, { color: colors.primary }]}>Share Current GPS Pin</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.menuItem, { borderBottomColor: colors.divider }]}
                onPress={handleBlockUser}
              >
                <Ionicons name="ban-outline" size={18} color={colors.emergency} style={{ marginRight: 10 }} />
                <Text style={[styles.menuText, { color: colors.emergency }]}>Block User</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.menuItem, { borderBottomWidth: 0 }]} onPress={() => setMenuVisible(false)}>
                <Text style={[styles.menuText, { color: colors.textSecondary }]}>Cancel</Text>
              </TouchableOpacity>
            </View>
          </TouchableOpacity>
        </Modal>
      </SafeAreaView>
    </AppBackground>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  headerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: 1
  },
  circleActionBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center'
  },
  headerAvatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 10,
    marginRight: 10
  },
  headerAvatarText: { color: '#FFFFFF', fontSize: 16, fontWeight: '800' },
  headerTitleBox: { flex: 1, marginRight: 8 },
  listContent: { paddingHorizontal: 14, paddingTop: 10, paddingBottom: 18 },
  securityBanner: {
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 14,
    borderWidth: 1,
    marginBottom: 14
  },
  messageRow: { flexDirection: 'row' },
  selfRow: { justifyContent: 'flex-end' },
  peerRow: { justifyContent: 'flex-start' },
  bubble: {
    maxWidth: '78%',
    minWidth: 72,
    paddingHorizontal: 14,
    paddingVertical: 9
  },
  messageText: { fontSize: 15, lineHeight: 21 },
  mapLinkPill: {
    marginTop: 7,
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 10,
    flexDirection: 'row',
    alignItems: 'center'
  },
  bubbleFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    marginTop: 3
  },
  timeText: { fontSize: 10, fontWeight: '500' },
  typingBox: { paddingHorizontal: 16, paddingVertical: 4 },
  composerBox: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderTopWidth: 1
  },
  attachBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 8
  },
  inputField: {
    flex: 1,
    minHeight: 40,
    maxHeight: 110,
    borderWidth: 1,
    borderRadius: 22,
    paddingHorizontal: 16,
    paddingVertical: 9,
    fontSize: 15
  },
  sendBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 8
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end'
  },
  menuSheet: {
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 18,
    borderTopWidth: 1
  },
  menuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 15,
    borderBottomWidth: StyleSheet.hairlineWidth
  },
  menuText: { fontSize: 15, fontWeight: '700' }
});

export default DirectChatScreen;
