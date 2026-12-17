import mongoose from 'mongoose';
import bcrypt from 'bcrypt';
import { USER_ROLES, ALL_ROLES } from '../constants/roles.js';

const userSchema = new mongoose.Schema(
  {
    fullName: {
      type: String,
      required: [true, 'Full name is required'],
      trim: true,
      minlength: [2, 'Full name must be at least 2 characters'],
      maxlength: [100, 'Full name cannot exceed 100 characters']
    },
    email: {
      type: String,
      required: [true, 'Email is required'],
      unique: true,
      trim: true,
      lowercase: true,
      match: [/^\S+@\S+\.\S+$/, 'Please provide a valid email address']
    },
    password: {
      type: String,
      required: [true, 'Password is required'],
      minlength: [6, 'Password must be at least 6 characters'],
      select: false
    },
    role: {
      type: String,
      enum: {
        values: ALL_ROLES,
        message: '{VALUE} is not a valid user role'
      },
      default: USER_ROLES.CITIZEN
    },
    locality: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Locality',
      default: null
    },
    verificationStatus: {
      type: String,
      enum: {
        values: ['UNVERIFIED', 'PENDING', 'VERIFIED'],
        message: '{VALUE} is not a valid verification status'
      },
      default: 'UNVERIFIED'
    },
    kycStatus: {
      type: String,
      enum: ['NOT_SUBMITTED', 'PENDING', 'APPROVED', 'REJECTED'],
      default: 'NOT_SUBMITTED'
    },
    kycChallengeCode: {
      type: String,
      default: null
    },
    kycRejectionReason: {
      type: String,
      default: ''
    },
    kycSubmittedAt: {
      type: Date,
      default: null
    },
    latestKycId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'KycSubmission',
      default: null
    },
    messagingRestrictedUntil: {
      type: Date,
      default: null
    },
    blockedUsers: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User'
      }
    ],
    locationSharing: {
      isEnabled: {
        type: Boolean,
        default: false
      },
      latitude: {
        type: Number,
        default: null
      },
      longitude: {
        type: Number,
        default: null
      },
      approximateLatitude: {
        type: Number,
        default: null
      },
      approximateLongitude: {
        type: Number,
        default: null
      },
      updatedAt: {
        type: Date,
        default: null
      },
      expiresAt: {
        type: Date,
        default: null
      },
      consentGrantedAt: {
        type: Date,
        default: null
      }
    },
    activeSosAlert: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'SosAlert',
      default: null
    },
    isActive: {
      type: Boolean,
      default: true
    }
  },
  {
    timestamps: true,
    toJSON: {
      transform: (doc, ret) => {
        delete ret.password;
        delete ret.__v;
        return ret;
      }
    }
  }
);

// Hash password before saving if modified
userSchema.pre('save', async function (next) {
  if (!this.isModified('password')) {
    return next();
  }
  try {
    const salt = await bcrypt.genSalt(10);
    this.password = await bcrypt.hash(this.password, salt);
    next();
  } catch (err) {
    next(err);
  }
});

// Instance method to compare password
userSchema.methods.comparePassword = async function (candidatePassword) {
  // If password field wasn't selected in query, retrieve it or handle safely
  if (!this.password) {
    throw new Error('Password field not selected on User document');
  }
  return bcrypt.compare(candidatePassword, this.password);
};

export const User = mongoose.model('User', userSchema);

