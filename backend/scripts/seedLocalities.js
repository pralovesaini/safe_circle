import { connectDB, disconnectDB } from '../src/config/db.js';
import { Locality } from '../src/models/locality.model.js';
import { logger } from '../src/utils/logger.js';

const sampleLocalities = [
  {
    name: 'Indiranagar',
    areaCode: 'INDIRA_01',
    centerLatitude: 12.9784,
    centerLongitude: 77.6408
  },
  {
    name: 'Koramangala 5th Block',
    areaCode: 'KORA_05',
    centerLatitude: 12.9352,
    centerLongitude: 77.6245
  },
  {
    name: 'HSR Layout Sector 2',
    areaCode: 'HSR_SEC2',
    centerLatitude: 12.9116,
    centerLongitude: 77.6474
  },
  {
    name: 'Whitefield IT Corridor',
    areaCode: 'WHITE_01',
    centerLatitude: 12.9698,
    centerLongitude: 77.7500
  },
  {
    name: 'Jayanagar 4th Block',
    areaCode: 'JAYA_04',
    centerLatitude: 12.9299,
    centerLongitude: 77.5833
  }
];

const seed = async () => {
  try {
    logger.info('Starting locality database seed...');
    await connectDB();

    for (const item of sampleLocalities) {
      const existing = await Locality.findOne({ areaCode: item.areaCode });
      if (!existing) {
        await Locality.create(item);
        logger.info(`Inserted locality: ${item.name} (${item.areaCode})`);
      } else {
        logger.info(`Locality ${item.areaCode} already exists. Skipping.`);
      }
    }

    const totalCount = await Locality.countDocuments();
    logger.info(`Seeding finished. Total localities in database: ${totalCount}`);
  } catch (error) {
    logger.error('Error during seeding:', error.message);
    process.exitCode = 1;
  } finally {
    await disconnectDB();
  }
};

seed();

