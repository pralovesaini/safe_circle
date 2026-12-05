import { Router } from 'express';
import { authenticateUser } from '../middleware/authenticateUser.js';
import {
  createSos,
  getActiveSos,
  getSosById,
  respondToSos,
  getSosConversation,
  postSosMessage,
  closeSos,
  cancelSos,
  getContacts,
  addContact,
  deleteContact
} from '../controllers/sos.controller.js';

const router = Router();

router.use(authenticateUser);

router.get('/contacts', getContacts);
router.post('/contacts', addContact);
router.delete('/contacts/:id', deleteContact);

router.post('/', createSos);
router.get('/active', getActiveSos);
router.get('/:id', getSosById);
router.post('/:id/respond', respondToSos);
router.get('/:id/conversation', getSosConversation);
router.post('/:id/messages', postSosMessage);
router.patch('/:id/close', closeSos);
router.post('/:id/cancel', cancelSos);

export default router;

