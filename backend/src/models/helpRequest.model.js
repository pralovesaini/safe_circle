import mongoose from 'mongoose';
import { HELP_REQUEST_STATUS } from '../constants/statusEnums.js';

const helpRequestSchema = new mongoose.Schema(
  {
    requester: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Requester user reference is required'],
      index: true
    },
    locality: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Locality',
      required: [true, 'Locality reference is required']
    },
    description: {
      type: String,
      required: [true, 'Help request description is required'],
      trim: true,
      minlength: [5, 'Description must be at least 5 characters']
    },
    approximateLatitude: {
      type: Number,
      required: [true, 'Approximate latitude is required'],
      min: [-90, 'Latitude must be between -90 and 90'],
      max: [90, 'Latitude must be between -90 and 90']
    },
    approximateLongitude: {
      type: Number,
      required: [true, 'Approximate longitude is required'],
      min: [-180, 'Longitude must be between -180 and 180'],
      max: [180, 'Longitude must be between -180 and 180']
    },
    status: {
      type: String,
      enum: {
        values: Object.values(HELP_REQUEST_STATUS),
        message: '{VALUE} is not a valid help request status'
      },
      default: HELP_REQUEST_STATUS.OPEN
    },
    expiresAt: {
      type: Date,
      required: [true, 'Expiration date/time is required']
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

// Indexes: HelpRequest locality and status
helpRequestSchema.index({ locality: 1, status: 1 });

// Virtual relationship to offers
helpRequestSchema.virtual('offers', {
  ref: 'HelpOffer',
  localField: '_id',
  foreignField: 'request'
});

export const HelpRequest = mongoose.model('HelpRequest', helpRequestSchema);

