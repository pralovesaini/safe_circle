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
import { useSelector } from 'react-redux';
import { useTheme } from '../../theme/ThemeContext.js';
import { AppBackground } from '../../components/AppBackground.js';
import { AppButton } from '../../components/AppButton.js';
import { LoadingIndicator } from '../../components/LoadingIndicator.js';
import { EmptyState } from '../../components/EmptyState.js';
import chatApi from '../../services/chatApi.js';
import chatSocket from '../../services/chatSocket.js';
import { locationService } from '../../services/locationService.js';
import { formatDate } from '../../utils/formatters.js';

export const DirectChatScreen = ({ navigation, route }) => {
  const { colors, typography, spacing } = useTheme();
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

  // Fetch Message History
  const fetchHistory = useCallback(async () => {
    try {
      if (!recipientId) return;
      const res = await chatApi.getDirectMessages(recipientId, { limit: 50 });
      const data = res?.data?.data || res?.data || res;
      setMessages(Array.isArray(data?.messages) ? data.messages : []);

      // Inform backend we have read these messages
      chatSocket.markDirectRead(recipientId);
    } catch (err) {
      console.warn('[DirectChatScreen] Fetch error:', err);
    } finally {
      setLoading(false);
    }
  }, [recipientId]);

  useEffect(() => {
    fetchHistory();
  }, [fetchHistory]);

  // Socket.IO Real-Time Listeners
  useEffect(() => {
    const unsubReceive = chatSocket.on('receive_direct_message', (newMsg) => {
      if (
        (newMsg.sender?._id === recipientId && newMsg.recipient?._id === currentUser?._id) ||
        (newMsg.sender === recipientId && newMsg.recipient === currentUser?._id)
      ) {
        setMessages((prev) => {
          if (prev.some((m) => m._id === newMsg._id)) return prev;
          return [...prev, newMsg];
        });
        chatSocket.markDirectRead(recipientId);
      }
    });

    const unsubSent = chatSocket.on('direct_message_sent', (sentMsg) => {
      setMessages((prev) => {
        if (prev.some((m) => m._id === sentMsg._id)) return prev;
        return [...prev, sentMsg];
      });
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

      // Prefer socket for real-time delivery
      try {
        const deliveredMsg = await chatSocket.sendDirectMessage(recipientId, textToSend);
        setMessages((prev) => {
          if (prev.some((m) => m._id === deliveredMsg._id)) return prev;
          return [...prev, deliveredMsg];
        });
      } catch (socketErr) {
        // Fallback to REST API if socket fails
        const res = await chatApi.sendDirectMessage(recipientId, textToSend);
        const savedMsg = res?.data?.data?.message || res?.data?.message;
        if (savedMsg) {
          setMessages((prev) => {
            if (prev.some((m) => m._id === savedMsg._id)) return prev;
            return [...prev, savedMsg];
          });
        }
      }
    } catch (err) {
      Alert.alert('Send Failed', err.message || 'Could not send message.');
    } finally {
      setSending(false);
    }
  };

  // Quick Share Emergency Location Pin in Chat
  const handleShareLocationPin = async () => {
    setMenuVisible(false);
    try {
      const pos = await locationService.getCurrentPosition({ allowIpFallback: true });
      const locText = `📍 My Live Location Pin: https://www.google.com/maps?q=${pos.latitude},${pos.longitude} (${pos.localityName})`;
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

  // Block User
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
      return <Text style={{ color: '#2563EB', fontSize: 11, fontWeight: '700', marginLeft: 4 }}>✓✓</Text>;
    }
    if (item.status === 'DELIVERED') {
      return <Text style={{ color: '#94A3B8', fontSize: 11, fontWeight: '700', marginLeft: 4 }}>✓✓</Text>;
    }
    return <Text style={{ color: '#94A3B8', fontSize: 11, fontWeight: '700', marginLeft: 4 }}>✓</Text>;
  };

  const renderMessage = ({ item }) => {
    const isMe =
      item.sender?._id === currentUser?._id || item.sender === currentUser?._id;
    const urlMatch = item.text?.match(/https?:\/\/[^\s]+/);

    return (
      <View style={[styles.messageRow, isMe ? styles.selfRow : styles.peerRow]}>
        <View
          style={[
            styles.bubble,
            isMe
              ? [styles.selfBubble, { backgroundColor: colors.primary }]
              : [styles.peerBubble, { backgroundColor: colors.surface, borderColor: colors.border }]
          ]}
        >
          <Text
            style={[
              styles.messageText,
              { color: isMe ? '#FFFFFF' : colors.textPrimary }
            ]}
          >
            {item.text}
          </Text>

          {urlMatch && (
            <TouchableOpacity
              style={{ marginTop: 6, paddingVertical: 4, paddingHorizontal: 8, borderRadius: 6, backgroundColor: isMe ? 'rgba(255,255,255,0.2)' : '#EFF6FF' }}
              onPress={() => Linking.openURL(urlMatch[0])}
            >
              <Text style={{ fontSize: 12, fontWeight: '700', color: isMe ? '#FFFFFF' : '#2563EB' }}>
                🗺️ Open Location in Maps ›
              </Text>
            </TouchableOpacity>
          )}

          <View style={styles.bubbleFooter}>
            <Text
              style={[
                styles.timeText,
                { color: isMe ? 'rgba(255,255,255,0.75)' : colors.textMuted }
              ]}
            >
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
      <View style={[styles.headerBar, { backgroundColor: colors.surface, borderBottomColor: colors.border }]}>
        <TouchableOpacity style={styles.backBtn} onPress={() => navigation.goBack()}>
          <Text style={{ fontSize: 20, color: colors.textPrimary }}>←</Text>
        </TouchableOpacity>

        <View style={styles.headerTitleBox}>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Text style={[typography.subtitle, { color: colors.textPrimary, fontWeight: '700' }]}>
              {recipientName}
            </Text>
            {recipientVerification === 'VERIFIED' && (
              <Text style={{ color: '#059669', fontSize: 11, marginLeft: 4, fontWeight: '800' }}>✓</Text>
            )}
          </View>
          <Text style={[typography.caption, { color: isPeerTyping ? '#2563EB' : colors.textMuted }]}>
            {isPeerTyping ? 'typing...' : recipientRole.replace('_', ' ')}
          </Text>
        </View>

        <TouchableOpacity style={styles.menuBtn} onPress={() => setMenuVisible(true)}>
          <Text style={{ fontSize: 20, color: colors.textPrimary }}>⋮</Text>
        </TouchableOpacity>
      </View>

      {/* Messages List */}
      {loading ? (
        <LoadingIndicator message="Loading conversation history..." />
      ) : (
        <FlatList
          ref={flatListRef}
          data={messages}
          keyExtractor={(item) => item._id}
          renderItem={renderMessage}
          contentContainerStyle={styles.listContent}
          onContentSizeChange={() => flatListRef.current?.scrollToEnd({ animated: true })}
          ListEmptyComponent={
            <EmptyState
              title="Secure 1-to-1 Chat"
              description={`Send a direct message to ${recipientName}. All messages are stored securely and encrypted in transit.`}
            />
          }
        />
      )}

      {/* Peer Typing Indicator */}
      {isPeerTyping && (
        <View style={styles.typingBox}>
          <Text style={{ fontSize: 12, fontStyle: 'italic', color: '#2563EB' }}>
            {recipientName} is typing...
          </Text>
        </View>
      )}

      {/* Input Composer */}
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 90 : 0}
      >
        <View style={[styles.composerBox, { backgroundColor: colors.surface, borderTopColor: colors.border }]}>
          <TouchableOpacity style={styles.attachBtn} onPress={handleShareLocationPin}>
            <Text style={{ fontSize: 20 }}>📍</Text>
          </TouchableOpacity>

          <TextInput
            style={[styles.inputField, { backgroundColor: colors.card, color: colors.textPrimary, borderColor: colors.border }]}
            placeholder="Type a secure message..."
            placeholderTextColor={colors.textMuted}
            value={inputText}
            onChangeText={handleInputChange}
            multiline
            maxLength={1000}
          />

          <TouchableOpacity
            style={[styles.sendBtn, { backgroundColor: inputText.trim() ? colors.primary : '#94A3B8' }]}
            onPress={handleSend}
            disabled={!inputText.trim() || sending}
          >
            <Text style={styles.sendBtnText}>➤</Text>
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>

      {/* Overflow Menu Modal */}
      <Modal visible={menuVisible} transparent animationType="fade" onRequestClose={() => setMenuVisible(false)}>
        <TouchableOpacity style={styles.modalOverlay} activeOpacity={1} onPress={() => setMenuVisible(false)}>
          <View style={[styles.menuSheet, { backgroundColor: colors.surface }]}>
            <TouchableOpacity style={styles.menuItem} onPress={handleShareLocationPin}>
              <Text style={[styles.menuText, { color: colors.primary }]}>📍 Share Current GPS Pin</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.menuItem} onPress={handleBlockUser}>
              <Text style={[styles.menuText, { color: colors.emergency }]}>🚫 Block User</Text>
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
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1
  },
  backBtn: { paddingRight: 12 },
  headerTitleBox: { flex: 1 },
  menuBtn: { paddingLeft: 12 },
  listContent: { padding: 14, paddingBottom: 20 },
  messageRow: { marginVertical: 4, flexDirection: 'row' },
  selfRow: { justifyContent: 'flex-end' },
  peerRow: { justifyContent: 'flex-start' },
  bubble: { maxWidth: '80%', padding: 10, borderRadius: 14 },
  selfBubble: { borderBottomRightRadius: 2 },
  peerBubble: { borderBottomLeftRadius: 2, borderWidth: 1 },
  messageText: { fontSize: 14, lineHeight: 19 },
  bubbleFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    marginTop: 4
  },
  timeText: { fontSize: 10 },
  typingBox: { paddingHorizontal: 16, paddingVertical: 4 },
  composerBox: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderTopWidth: 1
  },
  attachBtn: { padding: 6, marginRight: 6 },
  inputField: {
    flex: 1,
    minHeight: 40,
    maxHeight: 100,
    borderWidth: 1,
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 8,
    fontSize: 14
  },
  sendBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 8
  },
  sendBtnText: { color: '#FFFFFF', fontSize: 16, fontWeight: '700' },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.4)',
    justifyContent: 'flex-end'
  },
  menuSheet: {
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    padding: 16
  },
  menuItem: {
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#E2E8F0'
  },
  menuText: { fontSize: 15, fontWeight: '600', textAlign: 'center' }
});

export default DirectChatScreen;
