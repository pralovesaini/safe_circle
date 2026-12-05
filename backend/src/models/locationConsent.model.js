import mongoose from 'mongoose';
import { LOCATION_CONSENT_STATUS } from '../constants/statusEnums.js';

const locationConsentSchema = new mongoose.Schema(
  {
    requester: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Requester user reference is required'],
      index: true
    },
    helper: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Helper user reference is required'],
      index: true
    },
    consentStatus: {
      type: String,
      enum: {
        values: Object.values(LOCATION_CONSENT_STATUS),
        message: '{VALUE} is not a valid location consent status'
      },
      default: LOCATION_CONSENT_STATUS.PENDING
    },
    expiresAt: {
      type: Date,
      required: [true, 'Expiration timestamp is required'],
      index: true
    },
    revokedAt: {
      type: Date,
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

// Method to verify if consent is currently valid
locationConsentSchema.methods.isValid = function () {
  return (
    this.consentStatus === LOCATION_CONSENT_STATUS.GRANTED &&
    !this.revokedAt &&
    new Date() < this.expiresAt
  );
};

export const LocationConsent = mongoose.model('LocationConsent', locationConsentSchema);

