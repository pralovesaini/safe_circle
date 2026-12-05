import mongoose from 'mongoose';
import { HELP_OFFER_STATUS } from '../constants/statusEnums.js';

const helpOfferSchema = new mongoose.Schema(
  {
    request: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'HelpRequest',
      required: [true, 'Help request reference is required'],
      index: true
    },
    helper: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Helper user reference is required'],
      index: true
    },
    status: {
      type: String,
      enum: {
        values: Object.values(HELP_OFFER_STATUS),
        message: '{VALUE} is not a valid offer status'
      },
      default: HELP_OFFER_STATUS.PENDING
    }
  },
  {
    timestamps: { createdAt: true, updatedAt: true },
    toJSON: {
      transform: (doc, ret) => {
        delete ret.__v;
        return ret;
      }
    }
  }
);

export const HelpOffer = mongoose.model('HelpOffer', helpOfferSchema);

