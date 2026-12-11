import mongoose from 'mongoose';
import { SOS_STATUS, SOS_EMERGENCY_TYPES } from '../constants/statusEnums.js';

const responderSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true
    },
    acknowledgedAt: {
      type: Date,
      default: Date.now
    },
    status: {
      type: String,
      enum: ['ACKNOWLEDGED', 'EN_ROUTE', 'ON_SCENE', 'WITHDRAWN'],
      default: 'ACKNOWLEDGED'
    },
    notes: {
      type: String,
      default: '',
      trim: true
    }
  },
  { _id: true }
);

const trustedContactNotifiedSchema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    phone: { type: String, required: true },
    notifiedAt: { type: Date, default: Date.now },
    channel: { type: String, default: 'SMS_SIMULATED' }
  },
  { _id: false }
);

const sosAlertSchema = new mongoose.Schema(
  {
    sender: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Sender user reference is required'],
      index: true
    },
    senderName: {
      type: String,
      trim: true,
      default: ''
    },
    senderEmail: {
      type: String,
      trim: true,
      default: ''
    },
    locality: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Locality',
      required: [true, 'Locality reference is required'],
      index: true
    },
    emergencyType: {
      type: String,
      enum: {
        values: Object.values(SOS_EMERGENCY_TYPES),
        message: '{VALUE} is not a valid SOS emergency type'
      },
      default: SOS_EMERGENCY_TYPES.PHYSICAL_SAFETY
    },
    status: {
      type: String,
      enum: {
        values: Object.values(SOS_STATUS),
        message: '{VALUE} is not a valid SOS status'
      },
      default: SOS_STATUS.ACTIVE,
      index: true
    },
    defaultMessage: {
      type: String,
      default: 'EMERGENCY ALERT: A SafeCircle user needs assistance. Please check this alert and respond if you are able to help.'
    },
    preciseLocation: {
      latitude: { type: Number, default: null },
      longitude: { type: Number, default: null },
      isAvailable: { type: Boolean, default: true },
      accuracy: { type: Number, default: null }
    },
    approximateLocation: {
      latitude: { type: Number, required: true },
      longitude: { type: Number, required: true },
      address: { type: String, default: '' }
    },
    mapPreviewUrl: {
      type: String,
      default: ''
    },
    responders: [responderSchema],
    trustedContactsNotified: [trustedContactNotifiedSchema],
    closedAt: {
      type: Date,
      default: null
    },
    closedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    cancellationReason: {
      type: String,
      default: null
    },
    lastActivityAt: {
      type: Date,
      default: Date.now,
      index: true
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

// Indexes
sosAlertSchema.index({ locality: 1, status: 1 });
sosAlertSchema.index({ sender: 1, status: 1 });

export const SosAlert = mongoose.model('SosAlert', sosAlertSchema);

