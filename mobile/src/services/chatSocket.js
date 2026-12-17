import { io } from 'socket.io-client';
import { SOCKET_SERVER_URL, STORAGE_KEYS } from '../constants';
import { getCurrentServerUrl } from './api';
import secureStorage from './secureStorage';

class ChatSocketService {
  constructor() {
    this.socket = null;
    this.currentLocalityId = null;
    this.activeDirectChatPeerId = null;
    this.listeners = new Map(); // event -> Set of callbacks
  }

  async connect() {
    if (this.socket) {
      if (!this.socket.connected) {
        this.socket.connect();
      }
      return this.socket;
    }

    const token = await secureStorage.getItem(STORAGE_KEYS.AUTH_TOKEN);
    if (!token) {
      return null;
    }

    const serverUrl = getCurrentServerUrl() || SOCKET_SERVER_URL;
    this.socket = io(serverUrl, {
      auth: { token },
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionAttempts: 10,
      reconnectionDelay: 1000
    });

    this.socket.on('connect', () => {
      if (this.currentLocalityId) {
        this.joinGroup(this.currentLocalityId);
      }
      if (this.activeDirectChatPeerId) {
        this.socket.emit('set_active_direct_chat', { peerId: this.activeDirectChatPeerId });
      }
    });

    this.socket.on('connect_error', (err) => {
      if (__DEV__) {
        console.log('[Socket] Reconnecting:', err?.message || 'connection retry');
      }
      this._emitToListeners('error', err.message);
    });

    // Wire backend events to internal listeners
    const events = [
      'receive_message',
      'user_typing',
      'message_reported',
      'message_deleted',
      'group_announcement',
      'locality_presence',
      'receive_direct_message',
      'direct_message_sent',
      'direct_message_edited',
      'direct_typing',
      'direct_messages_read',
      'chat_request_received',
      'chat_request_updated',
      'sos_emergency_broadcast',
      'sos_created',
      'sos_staff_created',
      'sos_status_updated',
      'sos_message',
      'sos_acknowledged',
      'sos_notification',
      'report_status_updated',
      'notice_created',
      'new_notification',
      'verification_status_updated'
    ];

    events.forEach((event) => {
      this.socket.on(event, (data) => {
        this._emitToListeners(event, data);
      });
    });

    return this.socket;
  }

  joinGroup(localityId) {
    this.currentLocalityId = localityId;
    if (!this.socket || !this.socket.connected) {
      this.connect();
      return;
    }

    this.socket.emit('join_locality_group', { localityId }, (response) => {
      if (!response?.success) {
        this._emitToListeners('join_error', response?.error);
      }
    });
  }

  leaveGroup(localityId) {
    if (this.socket && this.socket.connected) {
      this.socket.emit('leave_locality_group', { localityId });
    }
    this.currentLocalityId = null;
  }

  joinSosRoom(sosId) {
    if (!sosId) return;
    if (!this.socket || !this.socket.connected) {
      this.connect();
      return;
    }
    this.socket.emit('join_sos_room', { sosId }, () => {});
  }

  sendMessage(localityId, text, isAnnouncement = false) {
    return new Promise((resolve, reject) => {
      if (!this.socket || !this.socket.connected) {
        return reject(new Error('Socket disconnected. Reconnecting...'));
      }

      let settled = false;
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          reject(new Error('Socket ack timeout'));
        }
      }, 3000);

      this.socket.emit('send_message', { localityId, text, isAnnouncement }, (response) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (response?.success) {
          resolve(response.message);
        } else {
          reject(new Error(response?.error || 'Failed to send message'));
        }
      });
    });
  }

  sendTyping(localityId, isTyping) {
    if (this.socket && this.socket.connected) {
      this.socket.emit('user_typing', { localityId, isTyping });
    }
  }

  reportMessage(messageId, reason) {
    return new Promise((resolve, reject) => {
      if (!this.socket || !this.socket.connected) {
        return reject(new Error('Socket disconnected'));
      }
      this.socket.emit('message_reported', { messageId, reason }, (response) => {
        if (response?.success) resolve(response);
        else reject(new Error(response?.error || 'Report failed'));
      });
    });
  }

  deleteMessage(messageId, reason) {
    return new Promise((resolve, reject) => {
      if (!this.socket || !this.socket.connected) {
        return reject(new Error('Socket disconnected'));
      }
      this.socket.emit('message_deleted', { messageId, reason }, (response) => {
        if (response?.success) resolve(response);
        else reject(new Error(response?.error || 'Delete failed'));
      });
    });
  }

  sendAnnouncement(localityId, text) {
    return new Promise((resolve, reject) => {
      if (!this.socket || !this.socket.connected) {
        return reject(new Error('Socket disconnected'));
      }
      this.socket.emit('group_announcement', { localityId, text }, (response) => {
        if (response?.success) resolve(response.announcement);
        else reject(new Error(response?.error || 'Announcement failed'));
      });
    });
  }

  sendDirectMessage(recipientId, text, attachments = []) {
    return new Promise((resolve, reject) => {
      if (!this.socket || !this.socket.connected) {
        return reject(new Error('Socket disconnected. Reconnecting...'));
      }

      let settled = false;
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          reject(new Error('Socket ack timeout'));
        }
      }, 3000);

      this.socket.emit('send_direct_message', { recipientId, text, attachments }, (response) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (response?.success) {
          resolve(response.message);
        } else {
          reject(new Error(response?.error || 'Failed to send message'));
        }
      });
    });
  }

  sendDirectTyping(recipientId, isTyping) {
    if (this.socket && this.socket.connected) {
      this.socket.emit('direct_typing', { recipientId, isTyping });
    }
  }

  markDirectRead(senderId) {
    return new Promise((resolve) => {
      if (!this.socket || !this.socket.connected) return resolve(false);
      this.socket.emit('mark_direct_read', { senderId }, (res) => {
        resolve(res?.success || false);
      });
    });
  }

  setActiveDirectChat(peerId) {
    this.activeDirectChatPeerId = peerId ? String(peerId) : null;
    if (this.socket && this.socket.connected) {
      this.socket.emit('set_active_direct_chat', { peerId: this.activeDirectChatPeerId });
    }
  }

  editDirectMessage(messageId, text) {
    return new Promise((resolve, reject) => {
      if (!this.socket || !this.socket.connected) {
        return reject(new Error('Socket disconnected'));
      }

      let settled = false;
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          reject(new Error('Socket edit ack timeout'));
        }
      }, 3000);

      this.socket.emit('edit_direct_message', { messageId, text }, (response) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (response?.success) {
          resolve(response.message);
        } else {
          reject(new Error(response?.error || 'Failed to edit message'));
        }
      });
    });
  }

  on(event, callback) {
    if (!this.listeners.has(event)) {
      this.listeners.set(event, new Set());
    }
    this.listeners.get(event).add(callback);
    return () => this.off(event, callback);
  }

  off(event, callback) {
    if (this.listeners.has(event)) {
      this.listeners.get(event).delete(callback);
    }
  }

  _emitToListeners(event, data) {
    if (this.listeners.has(event)) {
      this.listeners.get(event).forEach((cb) => {
        try {
          cb(data);
        } catch (e) {
          console.error(`Error in socket listener for ${event}:`, e);
        }
      });
    }
  }

  disconnect() {
    if (this.socket) {
      this.socket.disconnect();
      this.socket = null;
    }
    this.listeners.clear();
    this.currentLocalityId = null;
    this.activeDirectChatPeerId = null;
  }
}

export const chatSocket = new ChatSocketService();
export default chatSocket;

