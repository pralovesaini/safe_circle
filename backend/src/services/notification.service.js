import { Notification } from '../models/index.js';
import { getIO } from './socket.service.js';

export const notificationService = {
  async createAndEmit({
    recipient = null,
    locality = null,
    actor = null,
    type = 'SYSTEM',
    priority = 'NORMAL',
    title,
    body,
    data = {}
  }) {
    try {
      const notif = await Notification.create({
        recipient,
        locality,
        actor,
        type,
        priority,
        title,
        body,
        data,
        readBy: actor ? [actor] : []
      });

      const payload = {
        _id: notif._id,
        id: notif._id.toString(),
        type: notif.type,
        priority: notif.priority,
        title: notif.title,
        body: notif.body,
        data: notif.data,
        recipient: recipient ? String(recipient) : null,
        locality: locality ? String(locality) : null,
        actor: actor ? String(actor) : null,
        createdAt: notif.createdAt,
        isRead: false
      };

      const io = getIO();
      if (io) {
        if (recipient) {
          io.to(`user:${recipient}`).emit('new_notification', payload);
        } else if (locality) {
          io.to(`locality:${locality}`).emit('new_notification', payload);
        }
        if (type === 'SOS') {
          io.to('staff_sos_monitor').emit('new_notification', payload);
        }
      }

      return notif;
    } catch (err) {
      // Notification logging should never crash core flows
      return null;
    }
  }
};

export default notificationService;
