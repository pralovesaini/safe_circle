import { Router } from 'express';
import { authenticateUser } from '../middleware/authenticateUser.js';
import {
  getPoliceStations,
  getNearbyPlaces,
  getActiveSosMarkers
} from '../controllers/map.controller.js';
import { getNearbyUsers } from '../controllers/location.controller.js';

const router = Router();

// Public routes: Emergency facilities can be queried with or without authentication
router.get('/places', getNearbyPlaces);
router.get('/police-stations', getPoliceStations);

// Protected routes requiring authenticated user
router.use(authenticateUser);

router.get('/active-sos', getActiveSosMarkers);
router.get('/nearby-users', getNearbyUsers);

export default router;

