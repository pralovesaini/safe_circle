import mongoose from 'mongoose';

const localitySchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Locality name is required'],
      trim: true,
      maxlength: [150, 'Locality name cannot exceed 150 characters']
    },
    areaCode: {
      type: String,
      required: [true, 'Area code is required'],
      unique: true,
      trim: true,
      uppercase: true,
      index: true
    },
    centerLatitude: {
      type: Number,
      required: [true, 'Center latitude is required'],
      min: [-90, 'Latitude must be between -90 and 90'],
      max: [90, 'Latitude must be between -90 and 90']
    },
    centerLongitude: {
      type: Number,
      required: [true, 'Center longitude is required'],
      min: [-180, 'Longitude must be between -180 and 180'],
      max: [180, 'Longitude must be between -180 and 180']
    }
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    toJSON: {
      transform: (doc, ret) => {
        delete ret.__v;
        return ret;
      }
    }
  }
);

export const Locality = mongoose.model('Locality', localitySchema);

