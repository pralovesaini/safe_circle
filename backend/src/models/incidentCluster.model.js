import mongoose from 'mongoose';
import { INCIDENT_CATEGORIES } from '../constants/incidentEnums.js';
import { CLUSTER_STATUS, CLUSTER_REVIEW_STATUS } from '../constants/statusEnums.js';

const approximateLocationSchema = new mongoose.Schema(
  {
    latitude: { type: Number, required: true },
    longitude: { type: Number, required: true },
    address: { type: String, default: '' }
  },
  { _id: false }
);

const suggestedReportSchema = new mongoose.Schema(
  {
    report: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Report',
      required: [true, 'Report reference is required']
    },
    similarityScore: {
      type: Number,
      required: [true, 'Similarity score is required'],
      min: 0,
      max: 1
    },
    breakdown: {
      textSimilarity: { type: Number, default: 0 },
      spatialDistanceMeters: { type: Number, default: 0 },
      timeDifferenceHours: { type: Number, default: 0 },
      categoryMatch: { type: Boolean, default: true }
    },
    suggestedAt: {
      type: Date,
      default: Date.now
    },
    status: {
      type: String,
      enum: ['PENDING', 'CONFIRMED', 'REJECTED'],
      default: 'PENDING'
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
      default: null
    }
  },
  { _id: true }
);

const incidentClusterSchema = new mongoose.Schema(
  {
    locality: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Locality',
      required: [true, 'Locality reference is required'],
      index: true
    },
    category: {
      type: String,
      required: [true, 'Category is required'],
      enum: Object.values(INCIDENT_CATEGORIES)
    },
    title: {
      type: String,
      default: 'Incident Cluster',
      trim: true
    },
    reports: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Report'
      }
    ],
    suggestedReports: [suggestedReportSchema],
    reportCount: {
      type: Number,
      default: 1,
      min: [0, 'Report count cannot be negative']
    },
    approximateLocation: {
      type: approximateLocationSchema,
      required: true
    },
    firstReportedAt: {
      type: Date,
      default: Date.now
    },
    lastReportedAt: {
      type: Date,
      default: Date.now
    },
    clusterStatus: {
      type: String,
      enum: {
        values: Object.values(CLUSTER_STATUS),
        message: '{VALUE} is not a valid cluster status'
      },
      default: CLUSTER_STATUS.ACTIVE
    },
    reviewStatus: {
      type: String,
      enum: {
        values: Object.values(CLUSTER_REVIEW_STATUS),
        message: '{VALUE} is not a valid review status'
      },
      default: CLUSTER_REVIEW_STATUS.PENDING_REVIEW
    },
    moderatorNotes: {
      type: String,
      default: '',
      trim: true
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

// Indexes for cluster lookup and query optimization
incidentClusterSchema.index({ locality: 1, clusterStatus: 1 });
incidentClusterSchema.index({ locality: 1, category: 1, lastReportedAt: -1 });

export const IncidentCluster = mongoose.model('IncidentCluster', incidentClusterSchema);
