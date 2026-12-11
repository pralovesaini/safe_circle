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
  Linking,
  Dimensions
} from 'react-native';

const MAX_BUBBLE_WIDTH = Math.round(Dimensions.get('window').width * 0.74);
const MIN_BUBBLE_WIDTH = 108;
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useSelector, useDispatch } from 'react-redux';
import { useTheme } from '../../theme/ThemeContext.js';
import { AppBackground } from '../../components/AppBackground.js';
import { LoadingIndicator } from '../../components/LoadingIndicator.js';
import { EmptyState } from '../../components/EmptyState.js';
import chatApi from '../../services/chatApi.js';
import chatSocket from '../../services/chatSocket.js';
import {
  directConversationRead,
  fetchDirectConversations,
  setActiveDirectChatPeer,
  setDirectThreadCache
} from '../../redux/slices/chatSlice.js';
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

  const cachedThread = useSelector((state) =>
    recipientId ? state.chat.directMessagesByPeer?.[String(recipientId)] : null
  );

  const [messages, setMessages] = useState(cachedThread?.messages || []);
  const [loading, setLoading] = useState(!cachedThread?.messages?.length);
  const [inputText, setInputText] = useState('');
  const [sending, setSending] = useState(false);
  const [isPeerTyping, setIsPeerTyping] = useState(false);
  const [chatRequest, setChatRequest] = useState(cachedThread?.chatRequest ?? null);
  const [canMessage, setCanMessage] = useState(
    typeof cachedThread?.canMessage === 'boolean' ? cachedThread.canMessage : true
  );
  const [requestIntro, setRequestIntro] = useState('');
  const [submittingRequest, setSubmittingRequest] = useState(false);
  const [editingMsg, setEditingMsg] = useState(null);
  const [selectedMsg, setSelectedMsg] = useState(null);
  const [expandedEdits, setExpandedEdits] = useState({});
  const [menuVisible, setMenuVisible] = useState(false);

  const flatListRef = useRef(null);
  const typingTimeoutRef = useRef(null);

  const fetchHistory = useCallback(async () => {
    try {
      if (!recipientId) return;
      const res = await chatApi.getDirectMessages(recipientId, { limit: 50 });
      const data = res?.data?.data || res?.data || res;
      const fetchedMsgs = Array.isArray(data?.messages) ? data.messages : [];
      setMessages(fetchedMsgs);
      if (data?.chatRequest !== undefined) setChatRequest(data.chatRequest);
      if (typeof data?.canMessage === 'boolean') setCanMessage(data.canMessage);
      dispatch(
        setDirectThreadCache({
          peerId: recipientId,
          messages: fetchedMsgs,
          chatRequest: data?.chatRequest,
          canMessage: data?.canMessage
        })
      );
      dispatch(directConversationRead(recipientId));
      chatSocket.markDirectRead(recipientId);
      dispatch(fetchDirectConversations());
    } catch (err) {
      console.warn('[DirectChatScreen] Fetch error:', err);
    } finally {
      setLoading(false);
    }
  }, [recipientId, dispatch]);

  useEffect(() => {
    chatSocket.connect();
    fetchHistory();
  }, [fetchHistory]);

  useEffect(() => {
    if (!recipientId) return undefined;
    const syncActive = (active) => {
      const peer = active ? recipientId : null;
      dispatch(setActiveDirectChatPeer(peer));
      chatSocket.setActiveDirectChat(peer);
    };
    syncActive(true);
    const unsubFocus = navigation.addListener('focus', () => syncActive(true));
    const unsubBlur = navigation.addListener('blur', () => syncActive(false));
    return () => {
      unsubFocus();
      unsubBlur();
      syncActive(false);
    };
  }, [recipientId, navigation, dispatch]);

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
      const targetId = String(sentMsg?.recipient?._id || sentMsg?.recipient || '');
      if (targetId && targetId !== String(recipientId)) return;
      setMessages((prev) => {
        if (prev.some((m) => m._id === sentMsg._id)) return prev;
        // Replace optimistic temporary message with identical text if present
        const tempIdx = prev.findIndex(
          (m) => String(m._id || '').startsWith('temp-') && m.text === sentMsg.text
        );
        if (tempIdx >= 0) {
          const next = [...prev];
          next[tempIdx] = sentMsg;
          return next;
        }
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

    const unsubEdited = chatSocket.on('direct_message_edited', (updatedMsg) => {
      if (!updatedMsg?._id) return;
      setMessages((prev) => prev.map((m) => (m._id === updatedMsg._id ? updatedMsg : m)));
    });

    const handleReqEvent = (reqDoc) => {
      if (!reqDoc) return;
      const reqId = reqDoc.requester?._id || reqDoc.requester;
      const recId = reqDoc.recipient?._id || reqDoc.recipient;
      if (String(reqId) === String(recipientId) || String(recId) === String(recipientId)) {
        setChatRequest(reqDoc);
        const accepted = reqDoc.status === 'ACCEPTED';
        setCanMessage(accepted);
        if (accepted) {
          fetchHistory();
        }
      }
    };

    const unsubReqRecv = chatSocket.on('chat_request_received', handleReqEvent);
    const unsubReqUpd = chatSocket.on('chat_request_updated', handleReqEvent);

    return () => {
      unsubReceive();
      unsubSent();
      unsubTyping();
      unsubRead();
      unsubEdited();
      unsubReqRecv();
      unsubReqUpd();
    };
  }, [recipientId, currentUser, dispatch, fetchHistory]);

  const handleInputChange = (text) => {
    setInputText(text);
    if (!canMessage) return;
    chatSocket.sendDirectTyping(recipientId, true);
    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    typingTimeoutRef.current = setTimeout(() => {
      chatSocket.sendDirectTyping(recipientId, false);
    }, 2000);
  };

  const handleSend = async () => {
    const textToSend = inputText.trim();
    if (!textToSend || sending || !canMessage) return;

    if (editingMsg?._id) {
      try {
        setSending(true);
        setInputText('');
        chatSocket.sendDirectTyping(recipientId, false);
        const msgId = editingMsg._id;
        setEditingMsg(null);
        try {
          const edited = await chatSocket.editDirectMessage(msgId, textToSend);
          setMessages((prev) => prev.map((m) => (m._id === edited._id ? edited : m)));
        } catch (socketErr) {
          const res = await chatApi.editDirectMessage(msgId, textToSend);
          const edited = res?.data?.data?.message || res?.data?.message || res?.message;
          if (edited) {
            setMessages((prev) => prev.map((m) => (m._id === edited._id ? edited : m)));
          }
        }
      } catch (err) {
        Alert.alert('Edit Failed', err?.response?.data?.message || err.message || 'Could not edit message.');
      } finally {
        setSending(false);
      }
      return;
    }

    const tempId = `temp-${Date.now()}`;
    const optimisticMsg = {
      _id: tempId,
      sender: { _id: currentUser?._id, fullName: currentUser?.fullName },
      recipient: { _id: recipientId },
      text: textToSend,
      status: 'SENT',
      createdAt: new Date().toISOString()
    };

    try {
      setSending(true);
      setInputText('');
      setMessages((prev) => [...prev, optimisticMsg]);
      chatSocket.sendDirectTyping(recipientId, false);

      let savedMsg = null;
      try {
        savedMsg = await chatSocket.sendDirectMessage(recipientId, textToSend);
      } catch (socketErr) {
        const res = await chatApi.sendDirectMessage(recipientId, textToSend);
        savedMsg = res?.data?.data?.message || res?.data?.message || res?.message;
      }

      if (savedMsg?._id) {
        setMessages((prev) => {
          const withoutTemp = prev.filter((m) => m._id !== tempId);
          const next = withoutTemp.some((m) => m._id === savedMsg._id)
            ? withoutTemp
            : [...withoutTemp, savedMsg];
          dispatch(setDirectThreadCache({ peerId: recipientId, messages: next }));
          return next;
        });
      }
    } catch (err) {
      setMessages((prev) => prev.filter((m) => m._id !== tempId));
      setInputText(textToSend);
      Alert.alert('Send Failed', err?.response?.data?.message || err.message || 'Could not save message to server.');
    } finally {
      setSending(false);
    }
  };

  const handleSendChatRequest = async () => {
    if (!recipientId || submittingRequest) return;
    try {
      setSubmittingRequest(true);
      const res = await chatApi.sendChatRequest(recipientId, requestIntro.trim());
      const reqDoc = res?.data?.data?.chatRequest || res?.data?.chatRequest || res?.chatRequest;
      if (reqDoc) {
        setChatRequest(reqDoc);
        setCanMessage(reqDoc.status === 'ACCEPTED');
      }
      setRequestIntro('');
    } catch (err) {
      Alert.alert('Request Failed', err?.response?.data?.message || err.message || 'Could not send chat request.');
    } finally {
      setSubmittingRequest(false);
    }
  };

  const handleRespondToRequest = async (accept) => {
    if (!recipientId || submittingRequest) return;
    try {
      setSubmittingRequest(true);
      const res = accept
        ? await chatApi.acceptChatRequest(recipientId)
        : await chatApi.rejectChatRequest(recipientId);
      const reqDoc = res?.data?.data?.chatRequest || res?.data?.chatRequest || res?.chatRequest;
      if (reqDoc) {
        setChatRequest(reqDoc);
        setCanMessage(reqDoc.status === 'ACCEPTED');
      }
      dispatch(fetchDirectConversations());
      if (accept) {
        await fetchHistory();
      }
    } catch (err) {
      Alert.alert('Error', err?.response?.data?.message || err.message || 'Could not update request.');
    } finally {
      setSubmittingRequest(false);
    }
  };

  const canEditWithin24h = (msg) => {
    if (!msg?.createdAt) return false;
    return Date.now() - new Date(msg.createdAt).getTime() <= 24 * 60 * 60 * 1000;
  };

  const toggleEditHistory = (msgId) => {
    setExpandedEdits((prev) => ({ ...prev, [msgId]: !prev[msgId] }));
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

  const handleUnfriendUser = () => {
    setMenuVisible(false);
    Alert.alert(
      'Unfriend User',
      `Remove ${recipientName} from your friends? Neither of you can send direct messages until a new request is accepted.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Unfriend',
          style: 'destructive',
          onPress: async () => {
            try {
              const res = await chatApi.unfriendUser(recipientId);
              const reqDoc = res?.data?.data?.chatRequest || res?.data?.chatRequest || res?.chatRequest;
              if (reqDoc) {
                setChatRequest(reqDoc);
              }
              setCanMessage(false);
              setEditingMsg(null);
              setInputText('');
              dispatch(fetchDirectConversations());
            } catch (err) {
              Alert.alert('Error', err?.response?.data?.message || err.message || 'Could not unfriend user.');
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

    const hasEdits = Boolean(item.isEdited && Array.isArray(item.editHistory) && item.editHistory.length > 0);
    const isExpanded = Boolean(expandedEdits[item._id]);

    return (
      <View
        style={[
          styles.messageRow,
          {
            flexDirection: 'column',
            alignItems: isMe ? 'flex-end' : 'flex-start',
            marginTop: hasEdits ? 12 : isSamePrev ? 3 : 10,
            marginBottom: 2
          }
        ]}
      >
        {hasEdits && (
          <TouchableOpacity
            onPress={() => toggleEditHistory(item._id)}
            style={[styles.editedToggleBtn, { alignSelf: isMe ? 'flex-end' : 'flex-start' }]}
            accessibilityLabel={isExpanded ? 'Hide edits' : 'Edited'}
          >
            <Text style={[styles.editedToggleText, { color: colors.primary }]}>
              {isExpanded ? 'Hide edits' : 'Edited'}
            </Text>
          </TouchableOpacity>
        )}

        {hasEdits && isExpanded && item.editHistory.map((hist, hIdx) => (
          <View
            key={`${item._id}-hist-${hIdx}`}
            style={[
              styles.prevVersionBubble,
              {
                backgroundColor: isMe ? '#CA2851' : (colors.surfaceSecondary || '#F3F4F6'),
                alignSelf: isMe ? 'flex-end' : 'flex-start'
              }
            ]}
          >
            <Text style={[styles.messageText, { color: isMe ? 'rgba(255,255,255,0.92)' : colors.textSecondary, fontSize: 13 }]}>
              {hist.text}
            </Text>
          </View>
        ))}

        <View style={{ flexDirection: 'row', alignItems: 'center', alignSelf: isMe ? 'flex-end' : 'flex-start' }}>
          {isMe && (
            <TouchableOpacity
              onPress={() => setSelectedMsg(item)}
              style={styles.msgOptsBtn}
              accessibilityLabel="Message options"
            >
              <Ionicons name="ellipsis-vertical" size={14} color={colors.textMuted} />
            </TouchableOpacity>
          )}

          {isMe ? (
            <TouchableOpacity activeOpacity={0.9} onLongPress={() => setSelectedMsg(item)}>
              <LinearGradient
                colors={colors.gradientPrimary || ['#CA2851', '#FF6766']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={[styles.bubble, bubbleRadiusStyle]}
              >
                {bubbleInner}
              </LinearGradient>
            </TouchableOpacity>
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

          <LinearGradient colors={colors.gradientPrimary || ['#CA2851', '#FF6766']} style={styles.headerAvatar}>
            <Text style={styles.headerAvatarText}>
              {recipientName ? recipientName[0].toUpperCase() : '?'}
            </Text>
          </LinearGradient>

          <View style={styles.headerTitleBox}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Text style={[typography.subtitle, { color: colors.textPrimary, fontSize: 16 }]} numberOfLines={1}>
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
          {loading && messages.length === 0 ? (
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
                  icon={!canMessage ? '🛡️' : '🔒'}
                  title={!canMessage ? 'Chat Request Required' : 'Secure 1-to-1 Chat'}
                  description={
                    !canMessage
                      ? `Direct messaging with ${recipientName} requires mutual chat approval.`
                      : `Send a direct message to ${recipientName}. All messages are transmitted securely.`
                  }
                />
              }
            />
          )}

          {isPeerTyping && canMessage && (
            <View style={styles.typingBox}>
              <Text style={{ fontSize: 12, fontStyle: 'italic', color: colors.primary }}>
                {recipientName} is typing...
              </Text>
            </View>
          )}

          {editingMsg && (
            <View style={[styles.editingBanner, { backgroundColor: colors.primaryLight, borderTopColor: colors.border }]}>
              <View style={{ flex: 1, marginRight: 10 }}>
                <Text style={[typography.label, { color: colors.primary, fontSize: 11 }]}>
                  Editing message (within 24h)
                </Text>
                <Text style={[typography.caption, { color: colors.textSecondary }]} numberOfLines={1}>
                  {editingMsg.text}
                </Text>
              </View>
              <TouchableOpacity
                onPress={() => {
                  setEditingMsg(null);
                  setInputText('');
                }}
              >
                <Ionicons name="close-circle" size={20} color={colors.primary} />
              </TouchableOpacity>
            </View>
          )}

          {/* Sleek Composer or Instagram-style Chat Request Gate */}
          {!loading && !canMessage ? (() => {
            const myId = String(currentUser?._id || '');
            const requesterId = String(chatRequest?.requester?._id || chatRequest?.requester || '');
            const isIncoming = chatRequest?.status === 'PENDING' && requesterId && requesterId !== myId;
            const isOutgoing = chatRequest?.status === 'PENDING' && requesterId === myId;
            const isRejected = chatRequest?.status === 'REJECTED';
            const isUnfriended = chatRequest?.status === 'UNFRIENDED';

            if (isUnfriended) {
              const unfriendedById = String(chatRequest?.unfriendedBy || '');
              const iUnfriended = unfriendedById && unfriendedById === myId;
              return (
                <View style={[styles.requestFooterCard, { backgroundColor: colors.tabBarBg, borderTopColor: colors.border }]}>
                  <Text style={[typography.subtitle, { color: colors.textPrimary }]}>
                    Not Connected Anymore
                  </Text>
                  <Text style={[typography.caption, { color: colors.textSecondary, marginTop: 3, marginBottom: 8 }]}>
                    {iUnfriended
                      ? `You unfriended ${recipientName}. Send a chat request to message again.`
                      : `${recipientName} removed this chat connection. Send a new request to reconnect.`}
                  </Text>
                  <TextInput
                    style={[
                      styles.requestNoteInput,
                      {
                        backgroundColor: colors.inputBg || colors.surfaceSecondary,
                        color: colors.textPrimary,
                        borderColor: colors.border
                      }
                    ]}
                    placeholder="Optional note with your friend request..."
                    placeholderTextColor={colors.textMuted}
                    value={requestIntro}
                    onChangeText={setRequestIntro}
                    maxLength={300}
                  />
                  <TouchableOpacity
                    disabled={submittingRequest}
                    onPress={handleSendChatRequest}
                    style={[styles.requestPrimaryBtn, { backgroundColor: colors.primary }]}
                  >
                    <Text style={[typography.buttonSmall, { color: '#FFFFFF' }]}>
                      {submittingRequest ? 'Sending Request...' : 'Send Friend Request'}
                    </Text>
                  </TouchableOpacity>
                </View>
              );
            }

            if (isIncoming) {
              return (
                <View style={[styles.requestFooterCard, { backgroundColor: colors.tabBarBg, borderTopColor: colors.border }]}>
                  <Text style={[typography.subtitle, { color: colors.textPrimary }]}>
                    Accept message request from {recipientName}?
                  </Text>
                  <Text style={[typography.caption, { color: colors.textSecondary, marginTop: 3 }]}>
                    {chatRequest?.introMessage
                      ? `"${chatRequest.introMessage}"`
                      : 'If you accept, both of you can exchange messages and see chat updates.'}
                  </Text>
                  <View style={styles.requestActionRow}>
                    <TouchableOpacity
                      disabled={submittingRequest}
                      onPress={() => handleRespondToRequest(false)}
                      style={[styles.requestRejectBtn, { borderColor: colors.border, backgroundColor: colors.surfaceSecondary }]}
                    >
                      <Text style={[typography.buttonSmall, { color: colors.textSecondary }]}>Decline</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      disabled={submittingRequest}
                      onPress={() => handleRespondToRequest(true)}
                      style={[styles.requestApproveBtn, { backgroundColor: colors.primary }]}
                    >
                      <Text style={[typography.buttonSmall, { color: '#FFFFFF' }]}>
                        {submittingRequest ? 'Accepting...' : 'Accept'}
                      </Text>
                    </TouchableOpacity>
                  </View>
                </View>
              );
            }

            if (isOutgoing) {
              return (
                <View style={[styles.requestFooterCard, { backgroundColor: colors.tabBarBg, borderTopColor: colors.border }]}>
                  <Text style={[typography.subtitle, { color: colors.textPrimary }]}>
                    Message Request Sent
                  </Text>
                  <Text style={[typography.caption, { color: colors.textSecondary, marginTop: 3 }]}>
                    Waiting for {recipientName} to accept your request before you can send messages.
                  </Text>
                </View>
              );
            }

            if (isRejected) {
              return (
                <View style={[styles.requestFooterCard, { backgroundColor: colors.tabBarBg, borderTopColor: colors.border }]}>
                  <Text style={[typography.subtitle, { color: colors.emergency || '#CA2851' }]}>
                    Request Declined
                  </Text>
                  <Text style={[typography.caption, { color: colors.textSecondary, marginTop: 3 }]}>
                    {requesterId === myId
                      ? `${recipientName} declined your chat request.`
                      : `You declined ${recipientName}'s chat request.`}
                  </Text>
                  {requesterId !== myId && (
                    <TouchableOpacity
                      disabled={submittingRequest}
                      onPress={() => handleRespondToRequest(true)}
                      style={styles.requestPrimaryBtn}
                    >
                      <Text style={[typography.buttonSmall, { color: '#FFFFFF' }]}>Accept Request</Text>
                    </TouchableOpacity>
                  )}
                </View>
              );
            }

            return (
              <View style={[styles.requestFooterCard, { backgroundColor: colors.tabBarBg, borderTopColor: colors.border }]}>
                <Text style={[typography.subtitle, { color: colors.textPrimary, marginBottom: 6 }]}>
                  Send a Chat Request
                </Text>
                <TextInput
                  style={[
                    styles.requestNoteInput,
                    {
                      backgroundColor: colors.inputBg || colors.surfaceSecondary,
                      color: colors.textPrimary,
                      borderColor: colors.border
                    }
                  ]}
                  placeholder="Optional intro note with your request..."
                  placeholderTextColor={colors.textMuted}
                  value={requestIntro}
                  onChangeText={setRequestIntro}
                  maxLength={300}
                />
                  <TouchableOpacity
                  disabled={submittingRequest}
                  onPress={handleSendChatRequest}
                  style={[styles.requestPrimaryBtn, { backgroundColor: colors.primary }]}
                >
                  <Text style={[typography.buttonSmall, { color: '#FFFFFF' }]}>
                    {submittingRequest ? 'Sending Request...' : 'Send Chat Request'}
                  </Text>
                </TouchableOpacity>
              </View>
            );
          })() : (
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
                placeholder={editingMsg ? 'Edit message...' : 'Message...'}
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
                    colors={colors.gradientPrimary || ['#CA2851', '#FF6766']}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={styles.sendBtn}
                  >
                    <Ionicons name={editingMsg ? 'checkmark' : 'send'} size={16} color="#FFFFFF" />
                  </LinearGradient>
                ) : (
                  <View style={[styles.sendBtn, { backgroundColor: colors.surfaceSecondary, borderColor: colors.border, borderWidth: 1 }]}>
                    <Ionicons name="send" size={16} color={colors.textMuted} />
                  </View>
                )}
              </TouchableOpacity>
            </View>
          )}
        </KeyboardAvoidingView>

        <Modal visible={Boolean(selectedMsg)} transparent animationType="fade" onRequestClose={() => setSelectedMsg(null)}>
          <TouchableOpacity style={styles.modalOverlay} activeOpacity={1} onPress={() => setSelectedMsg(null)}>
            <View style={[styles.menuSheet, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              {canEditWithin24h(selectedMsg) ? (
                <TouchableOpacity
                  style={[styles.menuItem, { borderBottomColor: colors.divider }]}
                  onPress={() => {
                    const target = selectedMsg;
                    setSelectedMsg(null);
                    setEditingMsg(target);
                    setInputText(target?.text || '');
                  }}
                >
                  <Ionicons name="create-outline" size={18} color={colors.primary} style={{ marginRight: 10 }} />
                  <Text style={[styles.menuText, { color: colors.primary }]}>Edit Message</Text>
                </TouchableOpacity>
              ) : (
                <View style={[styles.menuItem, { borderBottomColor: colors.divider }]}>
                  <Ionicons name="time-outline" size={18} color={colors.textMuted} style={{ marginRight: 10 }} />
                  <Text style={[styles.menuText, { color: colors.textMuted }]}>Edit window expired (24h limit)</Text>
                </View>
              )}
              <TouchableOpacity style={[styles.menuItem, { borderBottomWidth: 0 }]} onPress={() => setSelectedMsg(null)}>
                <Text style={[styles.menuText, { color: colors.textSecondary }]}>Cancel</Text>
              </TouchableOpacity>
            </View>
          </TouchableOpacity>
        </Modal>

        <Modal visible={menuVisible} transparent animationType="fade" onRequestClose={() => setMenuVisible(false)}>
          <TouchableOpacity style={styles.modalOverlay} activeOpacity={1} onPress={() => setMenuVisible(false)}>
            <View style={[styles.menuSheet, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              {canMessage && (
                <TouchableOpacity
                  style={[styles.menuItem, { borderBottomColor: colors.divider }]}
                  onPress={handleShareLocationPin}
                >
                  <Ionicons name="location-outline" size={18} color={colors.primary} style={{ marginRight: 10 }} />
                  <Text style={[styles.menuText, { color: colors.primary }]}>Share Current GPS Pin</Text>
                </TouchableOpacity>
              )}
              {canMessage && (
                <TouchableOpacity
                  style={[styles.menuItem, { borderBottomColor: colors.divider }]}
                  onPress={handleUnfriendUser}
                >
                  <Ionicons name="person-remove-outline" size={18} color={colors.warning} style={{ marginRight: 10 }} />
                  <Text style={[styles.menuText, { color: colors.warning }]}>Unfriend {recipientName}</Text>
                </TouchableOpacity>
              )}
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
    maxWidth: MAX_BUBBLE_WIDTH,
    minWidth: MIN_BUBBLE_WIDTH,
    paddingHorizontal: 14,
    paddingVertical: 9
  },
  msgOptsBtn: {
    width: 26,
    height: 30,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 2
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
  menuText: { fontSize: 15, fontWeight: '700' },
  editedToggleBtn: {
    alignSelf: 'flex-start',
    paddingVertical: 2,
    paddingHorizontal: 4,
    marginBottom: 4
  },
  editedToggleText: {
    fontSize: 11,
    color: '#CA2851',
    fontWeight: '600'
  },
  prevVersionBubble: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 14,
    marginBottom: 4,
    opacity: 0.72,
    maxWidth: MAX_BUBBLE_WIDTH
  },
  editingBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderTopWidth: 1
  },
  requestFooterCard: {
    padding: 16,
    borderTopWidth: 1
  },
  requestActionRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 12
  },
  requestRejectBtn: {
    flex: 1,
    paddingVertical: 11,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center'
  },
  requestApproveBtn: {
    flex: 1,
    paddingVertical: 11,
    borderRadius: 12,
    backgroundColor: '#CA2851',
    alignItems: 'center',
    justifyContent: 'center'
  },
  requestPrimaryBtn: {
    marginTop: 10,
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: '#CA2851',
    alignItems: 'center',
    justifyContent: 'center'
  },
  requestNoteInput: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 14,
    maxHeight: 80
  }
});

export default DirectChatScreen;
