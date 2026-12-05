import { Notification } from '../models/index.js';

/**
 * GET /api/notifications
 * Fetch persisted notifications for current user & their locality
 */
export const getNotifications = async (req, res, next) => {
  try {
    const user = req.user;
    const userId = user._id;
    const localityId = req.query.locality || user.locality?._id || user.locality;

    const orFilters = [{ recipient: userId }];
    if (localityId) {
      orFilters.push({ locality: localityId, recipient: null });
    }

    const docs = await Notification.find({ $or: orFilters })
      .sort({ createdAt: -1 })
      .limit(50)
      .lean();

    const uidStr = String(userId);
    const notifications = docs.map((d) => {
      const isRead = Array.isArray(d.readBy) && d.readBy.some((id) => String(id) === uidStr);
      return {
        _id: d._id,
        id: String(d._id),
        type: d.type,
        priority: d.priority,
        title: d.title,
        body: d.body,
        data: d.data || {},
        locality: d.locality,
        recipient: d.recipient,
        createdAt: d.createdAt,
        isRead
      };
    });

    const unreadCount = notifications.filter((n) => !n.isRead).length;

    res.status(200).json({
      success: true,
      data: {
        notifications,
        unreadCount
      }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * PATCH /api/notifications/:id/read
 * Mark one notification as read for the authenticated user
 */
export const markNotificationRead = async (req, res, next) => {
  try {
    const { id } = req.params;
    const notif = await Notification.findByIdAndUpdate(
      id,
      { $addToSet: { readBy: req.user._id } },
      { new: true }
    );

    if (!notif) {
      return res.status(404).json({ success: false, message: 'Notification not found.' });
    }

    res.status(200).json({
      success: true,
      message: 'Notification marked as read.',
      data: { id: String(notif._id), isRead: true }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * PATCH /api/notifications/read-all
 * Mark all visible notifications as read for the authenticated user
 */
export const markAllNotificationsRead = async (req, res, next) => {
  try {
    const user = req.user;
    const userId = user._id;
    const localityId = user.locality?._id || user.locality;

    const orFilters = [{ recipient: userId }];
    if (localityId) {
      orFilters.push({ locality: localityId, recipient: null });
    }

    await Notification.updateMany(
      { $or: orFilters, readBy: { $ne: userId } },
      { $addToSet: { readBy: userId } }
    );

    res.status(200).json({
      success: true,
      message: 'All notifications marked as read.'
    });
  } catch (error) {
    next(error);
  }
};
