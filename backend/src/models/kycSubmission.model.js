import mongoose from 'mongoose';

const kycSubmissionSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'User reference is required'],
      index: true
    },
    locality: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Locality',
      default: null,
      index: true
    },
    fullName: {
      type: String,
      required: [true, 'Full legal name is required'],
      trim: true,
      minlength: 2,
      maxlength: 120
    },
    phone: {
      type: String,
      required: [true, 'Mobile number is required'],
      trim: true,
      maxlength: 20
    },
    idType: {
      type: String,
      enum: ['AADHAAR', 'PAN', 'VOTER_ID', 'DRIVING_LICENSE', 'COLLEGE_OR_WORK_ID'],
      required: [true, 'Government or institution ID type is required']
    },
    idNumberMasked: {
      type: String,
      required: [true, 'Masked ID number is required'],
      trim: true,
      maxlength: 40
    },
    address: {
      type: String,
      required: [true, 'Residential address is required'],
      trim: true,
      maxlength: 300
    },
    verificationCode: {
      type: String,
      required: [true, 'Live KYC challenge code is required'],
      trim: true,
      maxlength: 20
    },
    storageProvider: {
      type: String,
      enum: ['CLOUDINARY', 'IMAGEKIT', 'MONGODB'],
      default: 'MONGODB'
    },
    videoUrl: {
      type: String,
      default: null,
      trim: true
    },
    videoPublicId: {
      type: String,
      default: null,
      trim: true
    },
    videoMimeType: {
      type: String,
      required: true,
      trim: true
    },
    videoSizeBytes: {
      type: Number,
      required: true
    },
    videoData: {
      type: Buffer,
      default: null,
      select: false
    },
    documentPhotoUrl: {
      type: String,
      default: null,
      trim: true
    },
    documentPhotoPublicId: {
      type: String,
      default: null,
      trim: true
    },
    documentPhotoMimeType: {
      type: String,
      default: null,
      trim: true
    },
    documentPhotoSizeBytes: {
      type: Number,
      default: 0
    },
    documentPhotoData: {
      type: Buffer,
      default: null,
      select: false
    },
    status: {
      type: String,
      enum: ['PENDING', 'APPROVED', 'REJECTED'],
      default: 'PENDING',
      index: true
    },
    reviewedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    reviewedAt: {
      type: Date,
      default: null
    },
    reviewNotes: {
      type: String,
      trim: true,
      maxlength: 500,
      default: ''
    }
  },
  {
    timestamps: true,
    toJSON: {
      transform: (doc, ret) => {
        delete ret.__v;
        delete ret.videoData;
        delete ret.documentPhotoData;
        return ret;
      }
    }
  }
);

kycSubmissionSchema.index({ status: 1, createdAt: -1 });
kycSubmissionSchema.index({ user: 1, createdAt: -1 });

export const KycSubmission = mongoose.model('KycSubmission', kycSubmissionSchema);
export default KycSubmission;
