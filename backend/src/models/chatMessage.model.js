import mongoose from 'mongoose';

const chatMessageSchema = new mongoose.Schema(
  {
    locality: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Locality',
      required: [true, 'Locality reference is required'],
      index: true
    },
    sender: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Sender reference is required'],
      index: true
    },
    text: {
      type: String,
      required: [true, 'Message text is required'],
      trim: true,
      maxlength: [500, 'Message cannot exceed 500 characters']
    },
    messageType: {
      type: String,
      enum: {
        values: ['STANDARD', 'ANNOUNCEMENT', 'SYSTEM'],
        message: '{VALUE} is not a valid message type'
      },
      default: 'STANDARD'
    },
    isPinned: {
      type: Boolean,
      default: false,
      index: true
    },
    isDeleted: {
      type: Boolean,
      default: false,
      index: true
    },
    deletedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    deletedReason: {
      type: String,
      default: null
    },
    reports: [
      {
        reportedBy: {
          type: mongoose.Schema.Types.ObjectId,
          ref: 'User',
          required: true
        },
        reason: {
          type: String,
          required: true,
          trim: true
        },
        timestamp: {
          type: Date,
          default: Date.now
        }
      }
    ],
    aiSpamScore: {
      type: Number,
      default: 0,
      min: 0,
      max: 1
    },
    aiModeration: {
      isSpam: {
        type: Boolean,
        default: false
      },
      spamScore: {
        type: Number,
        default: 0
      },
      reason: {
        type: String,
        default: null
      },
      needsModeratorReview: {
        type: Boolean,
        default: false
      },
      evaluatedAt: {
        type: Date,
        default: null
      }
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

// Compound index for querying locality chat history by recency
chatMessageSchema.index({ locality: 1, createdAt: -1 });

export const ChatMessage = mongoose.model('ChatMessage', chatMessageSchema);

