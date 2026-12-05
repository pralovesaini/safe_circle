import { connectDB, disconnectDB } from '../src/config/db.js';
import { ENV } from '../src/config/env.js';
import { User, Locality } from '../src/models/index.js';
import { USER_ROLES } from '../src/constants/roles.js';

async function seedAdminUsers() {
  try {
    await connectDB(ENV.MONGODB_URI);

    const locality = await Locality.findOne() || await Locality.create({
      name: 'Indiranagar 100ft',
      areaCode: 'INDIRA_01',
      centerLatitude: 12.9784,
      centerLongitude: 77.6408
    });

    const staffAccounts = [
      {
        fullName: 'Inspector Vikram Clust',
        email: 'inspector.clust@example.com',
        password: 'Admin@12345',
        role: USER_ROLES.POLICE_ADMIN,
        verificationStatus: 'VERIFIED',
        badgeNumber: 'DL-POLICE-09',
        locality: locality._id,
        localityCode: locality.areaCode,
        isActive: true
      },
      {
        fullName: 'Anita Sharma (Community Mod)',
        email: 'anita.mod@example.com',
        password: 'Admin@12345',
        role: USER_ROLES.MODERATOR,
        verificationStatus: 'VERIFIED',
        locality: locality._id,
        localityCode: locality.areaCode,
        isActive: true
      }
    ];

    for (const acc of staffAccounts) {
      const existing = await User.findOne({ email: acc.email });
      if (existing) {
        existing.fullName = acc.fullName;
        existing.role = acc.role;
        existing.password = acc.password;
        existing.verificationStatus = 'VERIFIED';
        existing.locality = acc.locality;
        await existing.save();
        console.log(`[SEED] Updated ${acc.email} (${acc.role})`);
      } else {
        await User.create(acc);
        console.log(`[SEED] Created ${acc.email} (${acc.role})`);
      }
    }

    console.log('[SEED] Demo staff accounts successfully seeded in MongoDB Atlas!');
  } catch (error) {
    console.error('[SEED] Failed to seed staff accounts:', error);
  } finally {
    await disconnectDB();
    process.exit(0);
  }
}

seedAdminUsers();
