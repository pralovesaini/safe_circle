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
      return <Ionicons name="checkmark-done" size={14} color="#FFFFFF" style={{ marginLeft: 4 }} />;
    }
    return (
      <Ionicons
        name={item.status === 'DELIVERED' ? 'checkmark-done' : 'checkmark'}
        size={13}
        color="rgba(255,255,255,0.7)"
        style={{ marginLeft: 4 }}
      />
    );
  };

  const renderMessage = ({ item }) => {
    const isMe = item.sender?._id === currentUser?._id || item.sender === currentUser?._id;
    const urlMatch = item.text?.match(/https?:\/\/[^\s]+/);

    return (
      <View style={[styles.messageRow, isMe ? styles.selfRow : styles.peerRow]}>
        <View
          style={[
            styles.bubble,
            isMe
              ? [styles.selfBubble, { backgroundColor: colors.primary }]
              : [
                  styles.peerBubble,
                  { backgroundColor: colors.surfaceElevated || colors.surface, borderColor: colors.border }
                ]
          ]}
        >
          <Text style={[styles.messageText, { color: isMe ? '#FFFFFF' : colors.textPrimary }]}>
            {item.text}
          </Text>

          {urlMatch && (
            <TouchableOpacity
              style={[
                styles.mapLinkPill,
                { backgroundColor: isMe ? 'rgba(255,255,255,0.18)' : colors.primaryLight }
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
            <Text style={[styles.timeText, { color: isMe ? 'rgba(255,255,255,0.78)' : colors.textMuted }]}>
              {formatDate(item.createdAt)}
            </Text>
            {renderStatusCheckmarks(item, isMe)}
          </View>
        </View>
      </View>
    );
  };

  return (
    <AppBackground>
      <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
        {/* Header Bar */}
        <View style={[styles.headerBar, { backgroundColor: colors.tabBarBg, borderBottomColor: colors.border }]}>
          <TouchableOpacity style={styles.backBtn} onPress={() => navigation.goBack()}>
            <Ionicons name="arrow-back" size={22} color={colors.textPrimary} />
          </TouchableOpacity>

          <LinearGradient colors={colors.gradientPrimary || ['#F46484', '#C81938']} style={styles.headerAvatar}>
            <Text style={styles.headerAvatarText}>
              {recipientName ? recipientName[0].toUpperCase() : '?'}
            </Text>
          </LinearGradient>

          <View style={styles.headerTitleBox}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Text style={[typography.subtitle, { color: colors.textPrimary, fontWeight: '700' }]} numberOfLines={1}>
                {recipientName}
              </Text>
              {recipientVerification === 'VERIFIED' && (
                <Ionicons name="checkmark-circle" size={14} color={colors.success} style={{ marginLeft: 5 }} />
              )}
            </View>
            <Text style={[typography.caption, { color: isPeerTyping ? colors.primary : colors.textSecondary }]}>
              {isPeerTyping ? 'typing...' : recipientRole.replace('_', ' ')}
            </Text>
          </View>

          <TouchableOpacity style={styles.menuBtn} onPress={() => setMenuVisible(true)}>
            <Ionicons name="ellipsis-vertical" size={20} color={colors.textPrimary} />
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

          {/* Sleek Composer */}
          <View style={[styles.composerBox, { backgroundColor: colors.tabBarBg, borderTopColor: colors.border }]}>
            <TouchableOpacity
              style={[styles.attachBtn, { backgroundColor: colors.primaryLight }]}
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
              placeholder="Type a secure message..."
              placeholderTextColor={colors.textMuted}
              value={inputText}
              onChangeText={handleInputChange}
              multiline
              maxLength={1000}
            />

            <TouchableOpacity
              style={[
                styles.sendBtn,
                { backgroundColor: inputText.trim() ? colors.primary : colors.surfaceSecondary }
              ]}
              onPress={handleSend}
              disabled={!inputText.trim() || sending}
              accessibilityLabel="Send message"
            >
              <Ionicons
                name="send"
                size={16}
                color={inputText.trim() ? '#FFFFFF' : colors.textMuted}
              />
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
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: 1
  },
  backBtn: { padding: 6, marginRight: 6 },
  headerAvatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10
  },
  headerAvatarText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
  headerTitleBox: { flex: 1 },
  menuBtn: { padding: 6 },
  listContent: { padding: 14, paddingBottom: 20 },
  messageRow: { marginVertical: 4, flexDirection: 'row' },
  selfRow: { justifyContent: 'flex-end' },
  peerRow: { justifyContent: 'flex-start' },
  bubble: { maxWidth: '80%', paddingHorizontal: 14, paddingVertical: 10, borderRadius: 18 },
  selfBubble: { borderBottomRightRadius: 4 },
  peerBubble: { borderBottomLeftRadius: 4, borderWidth: 1 },
  messageText: { fontSize: 14, lineHeight: 20 },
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
    marginTop: 5
  },
  timeText: { fontSize: 10 },
  typingBox: { paddingHorizontal: 16, paddingVertical: 4 },
  composerBox: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderTopWidth: 1
  },
  attachBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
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
    paddingHorizontal: 15,
    paddingVertical: 8,
    fontSize: 14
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
