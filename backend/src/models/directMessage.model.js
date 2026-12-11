import mongoose from 'mongoose';

const directMessageSchema = new mongoose.Schema(
  {
    conversationId: {
      type: String,
      required: true,
      index: true
    },
    sender: {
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
    text: {
      type: String,
      required: [true, 'Message text is required'],
      trim: true,
      maxlength: [1000, 'Message cannot exceed 1000 characters']
    },
    attachments: [
      {
        type: String,
        trim: true
      }
    ],
    status: {
      type: String,
      enum: ['SENT', 'DELIVERED', 'READ'],
      default: 'SENT',
      index: true
    },
    readAt: {
      type: Date,
      default: null
    },
    isEdited: {
      type: Boolean,
      default: false
    },
    editedAt: {
      type: Date,
      default: null
    },
    editHistory: [
      {
        text: {
          type: String,
          required: true,
          trim: true
        },
        editedAt: {
          type: Date,
          default: Date.now
        }
      }
    ]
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

// Compound indexes for fast conversation history & unread querying
directMessageSchema.index({ conversationId: 1, createdAt: -1 });
directMessageSchema.index({ recipient: 1, status: 1 });
directMessageSchema.index({ sender: 1, createdAt: -1 });
directMessageSchema.index({ recipient: 1, createdAt: -1 });

export const DirectMessage = mongoose.model('DirectMessage', directMessageSchema);
export default DirectMessage;
