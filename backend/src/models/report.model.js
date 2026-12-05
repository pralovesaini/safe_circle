import mongoose from 'mongoose';
import { INCIDENT_CATEGORIES, INCIDENT_SEVERITY } from '../constants/incidentEnums.js';
import { REPORT_STATUS, AI_STATUS, REPORT_CLUSTER_STATUS } from '../constants/statusEnums.js';

const reportSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'User reference is required']
    },
    locality: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Locality',
      required: [true, 'Locality reference is required']
    },
    description: {
      type: String,
      required: [true, 'Incident description is required'],
      trim: true,
      minlength: [10, 'Description must be at least 10 characters']
    },
    sanitizedDescription: {
      type: String,
      default: null,
      trim: true
    },
    category: {
      type: String,
      required: [true, 'Incident category is required'],
      enum: {
        values: Object.values(INCIDENT_CATEGORIES),
        message: '{VALUE} is not a valid incident category'
      }
    },
    severity: {
      type: String,
      enum: {
        values: Object.values(INCIDENT_SEVERITY),
        message: '{VALUE} is not a valid severity level'
      },
      default: INCIDENT_SEVERITY.MEDIUM
    },
    latitude: {
      type: Number,
      required: [true, 'Latitude is required'],
      min: [-90, 'Latitude must be between -90 and 90'],
      max: [90, 'Latitude must be between -90 and 90']
    },
    longitude: {
      type: Number,
      required: [true, 'Longitude is required'],
      min: [-180, 'Longitude must be between -180 and 180'],
      max: [180, 'Longitude must be between -180 and 180']
    },
    isAnonymous: {
      type: Boolean,
      default: false
    },
    aiStatus: {
      type: String,
      enum: {
        values: Object.values(AI_STATUS),
        message: '{VALUE} is not a valid AI status'
      },
      default: AI_STATUS.PENDING
    },
    reportStatus: {
      type: String,
      enum: {
        values: Object.values(REPORT_STATUS),
        message: '{VALUE} is not a valid report status'
      },
      default: REPORT_STATUS.REPORTED
    },
    verifiedBy: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User'
      }
    ],
    verificationCount: {
      type: Number,
      default: 0
    },
    actionTaken: {
      type: String,
      trim: true,
      default: null
    },
    resolutionNotes: {
      type: String,
      trim: true,
      default: null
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
    resolvedAt: {
      type: Date,
      default: null
    },
    actionHistory: [
      {
        status: { type: String, trim: true },
        actionTaken: { type: String, trim: true },
        notes: { type: String, trim: true },
        actorName: { type: String, trim: true },
        actorRole: { type: String, trim: true },
        createdAt: { type: Date, default: Date.now }
      }
    ],
    incidentCluster: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'IncidentCluster',
      default: null
    },
    suggestedCluster: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'IncidentCluster',
      default: null
    },
    clusterReviewStatus: {
      type: String,
      enum: {
        values: Object.values(REPORT_CLUSTER_STATUS),
        message: '{VALUE} is not a valid cluster review status'
      },
      default: REPORT_CLUSTER_STATUS.UNASSIGNED
    },
    clusterSimilarityScore: {
      type: Number,
      default: 0
    },
    aiClassification: {
      category: {
        type: String,
        default: null
      },
      confidence: {
        type: Number,
        default: 0
      },
      severity: {
        type: String,
        default: 'MEDIUM'
      },
      explanation: {
        type: String,
        default: null
      },
      needsHumanReview: {
        type: Boolean,
        default: false
      },
      evaluatedAt: {
        type: Date,
        default: null
      }
    },
    piiRedaction: {
      hasPii: {
        type: Boolean,
        default: false
      },
      redactedTypes: [{
        type: String
      }],
      sanitizedDescription: {
        type: String,
        default: null
      }
    }
  },
  {
    timestamps: true,
    toJSON: {
      transform: (doc, ret) => {
        // If anonymous, mask reporter user reference for privacy
        if (ret.isAnonymous) {
          delete ret.user;
        }
        delete ret.__v;
        return ret;
      }
    }
  }
);

// Indexes as per Task 4:
// - Report locality and createdAt
reportSchema.index({ locality: 1, createdAt: -1 });

// - Report category and severity
reportSchema.index({ category: 1, severity: 1 });

export const Report = mongoose.model('Report', reportSchema);

