import mongoose from 'mongoose';

const sosMessageSchema = new mongoose.Schema(
  {
    sosAlert: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'SosAlert',
      required: [true, 'SOS Alert reference is required'],
      index: true
    },
    sender: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Sender reference is required']
    },
    text: {
      type: String,
      required: [true, 'Message text is required'],
      trim: true,
      maxlength: [1000, 'SOS message cannot exceed 1000 characters']
    },
    messageType: {
      type: String,
      enum: ['STANDARD', 'SYSTEM_UPDATE', 'ALERT_BROADCAST'],
      default: 'STANDARD'
    },
    isSender: {
      type: Boolean,
      default: false
    },
    isStaff: {
      type: Boolean,
      default: false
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

sosMessageSchema.index({ sosAlert: 1, createdAt: 1 });

export const SosMessage = mongoose.model('SosMessage', sosMessageSchema);

