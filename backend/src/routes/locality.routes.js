import { Router } from 'express';
import {
  getAllLocalities,
  searchLocalities,
  resolveLocality,
  getLocalityById
} from '../controllers/locality.controller.js';

const router = Router();

// Publicly readable & resolvable for registration and live GPS locality selection
router.get('/', getAllLocalities);
router.get('/search', searchLocalities);
router.post('/resolve', resolveLocality);
router.get('/:id', getLocalityById);

export default router;

