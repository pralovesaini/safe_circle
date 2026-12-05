import mongoose from 'mongoose';

const policeStationSchema = new mongoose.Schema(
  {
    stationId: {
      type: String,
      required: true,
      unique: true,
      trim: true
    },
    name: {
      type: String,
      required: [true, 'Police station name is required'],
      trim: true
    },
    city: {
      type: String,
      default: '',
      trim: true
    },
    localityCode: {
      type: String,
      default: 'GENERAL',
      trim: true
    },
    latitude: {
      type: Number,
      required: true
    },
    longitude: {
      type: Number,
      required: true
    },
    address: {
      type: String,
      required: [true, 'Address is required'],
      trim: true
    },
    phone: {
      type: String,
      default: null,
      trim: true
    },
    emergencyHelpline: {
      type: String,
      default: '112'
    },
    dataSource: {
      type: String,
      default: 'OpenStreetMap & Official Police Directory'
    },
    lastVerifiedDate: {
      type: Date,
      default: Date.now
    },
    isVerified: {
      type: Boolean,
      default: true
    },
    isFlaggedOutdated: {
      type: Boolean,
      default: false
    },
    flagReason: {
      type: String,
      default: null
    },
    flaggedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    }
  },
  {
    timestamps: true,
    toJSON: {
      transform: (doc, ret) => {
        delete ret.__v;
        return ret;
      }
    }
  }
);

policeStationSchema.index({ city: 1, localityCode: 1 });

export const PoliceStation = mongoose.model('PoliceStation', policeStationSchema);

