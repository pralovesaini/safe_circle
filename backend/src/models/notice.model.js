import mongoose from 'mongoose';
import { NOTICE_STATUS } from '../constants/statusEnums.js';

const noticeSchema = new mongoose.Schema(
  {
    locality: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Locality',
      required: [true, 'Locality reference is required'],
      index: true
    },
    author: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Author reference is required'],
      index: true
    },
    title: {
      type: String,
      required: [true, 'Notice title is required'],
      trim: true,
      maxlength: [200, 'Title cannot exceed 200 characters']
    },
    content: {
      type: String,
      required: [true, 'Notice content is required'],
      trim: true
    },
    status: {
      type: String,
      enum: {
        values: Object.values(NOTICE_STATUS),
        message: '{VALUE} is not a valid notice status'
      },
      default: NOTICE_STATUS.ACTIVE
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

export const Notice = mongoose.model('Notice', noticeSchema);

