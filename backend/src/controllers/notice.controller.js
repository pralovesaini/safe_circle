import { Notice } from '../models/index.js';
import { USER_ROLES } from '../constants/roles.js';

export const getNotices = async (req, res, next) => {
  try {
    const user = req.user;
    const { locality } = req.query;

    const query = {
      status: 'ACTIVE'
    };

    const isStaff = [USER_ROLES.MODERATOR, USER_ROLES.POLICE_ADMIN].includes(user.role);
    if (locality) {
      query.locality = locality;
    } else if (!isStaff && user.locality) {
      query.locality = user.locality;
    }

    const notices = await Notice.find(query)
      .populate('author', 'fullName role')
      .populate('locality', 'name areaCode')
      .sort({ createdAt: -1 })
      .limit(50);

    res.status(200).json({
      success: true,
      data: { notices }
    });
  } catch (error) {
    next(error);
  }
};

export const createNotice = async (req, res, next) => {
  try {
    const user = req.user;
    const { title, content, locality: targetLocality } = req.body;

    const isStaff = [USER_ROLES.MODERATOR, USER_ROLES.POLICE_ADMIN].includes(user.role);
    if (!isStaff) {
      return res.status(403).json({
        success: false,
        message: 'Only moderators or police administrators can publish official community notices.'
      });
    }

    const noticeLocality = targetLocality || user.locality;
    if (!noticeLocality) {
      return res.status(400).json({
        success: false,
        message: 'Locality is required.'
      });
    }

    const notice = await Notice.create({
      locality: noticeLocality,
      author: user._id,
      title,
      content
    });

    const populated = await Notice.findById(notice._id)
      .populate('author', 'fullName role')
      .populate('locality', 'name areaCode');

    try {
      const { getIO } = await import('../services/socket.service.js');
      const { notificationService } = await import('../services/notification.service.js');
      const io = getIO();
      if (io) {
        io.to(`locality:${noticeLocality}`).emit('notice_created', { notice: populated });
      }
      await notificationService.createAndEmit({
        locality: noticeLocality,
        actor: user._id,
        type: 'BULLETIN',
        priority: 'HIGH',
        title: `Safety Bulletin: ${title}`,
        body: content,
        data: { noticeId: String(notice._id), localityId: String(noticeLocality) }
      });
    } catch (e) {}

    res.status(201).json({
      success: true,
      data: { notice: populated }
    });
  } catch (error) {
    next(error);
  }
};

