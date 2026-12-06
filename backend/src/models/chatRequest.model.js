import mongoose from 'mongoose';

const chatRequestSchema = new mongoose.Schema(
  {
    conversationId: {
      type: String,
      required: true,
      unique: true,
      index: true
    },
    requester: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true
    },
    recipient: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true
    },
    status: {
      type: String,
      enum: ['PENDING', 'ACCEPTED', 'REJECTED', 'UNFRIENDED'],
      default: 'PENDING',
      index: true
    },
    introMessage: {
      type: String,
      trim: true,
      maxlength: [500, 'Request message cannot exceed 500 characters'],
      default: ''
    },
    unfriendedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    respondedAt: {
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

chatRequestSchema.index({ recipient: 1, status: 1, createdAt: -1 });
chatRequestSchema.index({ requester: 1, status: 1, createdAt: -1 });

export const ChatRequest = mongoose.model('ChatRequest', chatRequestSchema);
export default ChatRequest;
