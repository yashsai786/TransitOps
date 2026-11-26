import mongoose from 'mongoose';

const geoPointSchema = new mongoose.Schema(
  {
    type: {
      type: String,
      enum: ['Point'],
      required: true
    },
    // GeoJSON Point coordinate ordering: [longitude, latitude] in WGS84 degrees
    coordinates: {
      type: [Number],
      required: true,
      validate: {
        validator: (coords) =>
          Array.isArray(coords) &&
          coords.length === 2 &&
          Number.isFinite(coords[0]) &&
          coords[0] >= -180 &&
          coords[0] <= 180 &&
          Number.isFinite(coords[1]) &&
          coords[1] >= -90 &&
          coords[1] <= 90,
        message: 'GeoJSON Point coordinates must be [longitude, latitude] within valid bounds'
      }
    }
  },
  { _id: false }
);

const routeGeometrySchema = new mongoose.Schema(
  {
    type: {
      type: String,
      enum: ['LineString'],
      required: true
    },
    // GeoJSON LineString coordinate ordering: [[longitude, latitude], ...]
    coordinates: {
      type: [[Number]],
      required: true,
      validate: {
        validator: (coords) =>
          Array.isArray(coords) &&
          coords.length >= 2 &&
          coords.every(
            (pair) =>
              Array.isArray(pair) &&
              pair.length === 2 &&
              Number.isFinite(pair[0]) &&
              pair[0] >= -180 &&
              pair[0] <= 180 &&
              Number.isFinite(pair[1]) &&
              pair[1] >= -90 &&
              pair[1] <= 90
          ),
        message:
          'GeoJSON LineString coordinates must contain at least 2 valid [longitude, latitude] pairs'
      }
    }
  },
  { _id: false }
);

const tripSchema = new mongoose.Schema(
  {
    source: {
      type: String,
      required: [true, 'Origin source location is required'],
      trim: true
    },
    destination: {
      type: String,
      required: [true, 'Destination location is required'],
      trim: true
    },
    sourceCoordinates: {
      type: geoPointSchema,
      default: null
    },
    destinationCoordinates: {
      type: geoPointSchema,
      default: null
    },
    vehicle: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Vehicle',
      required: [true, 'Assigned vehicle reference is required']
    },
    driver: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Driver',
      required: [true, 'Assigned driver reference is required']
    },
    // Cargo weight in kilograms (kg)
    cargoWeight: {
      type: Number,
      required: [true, 'Cargo weight is required (in kg)'],
      min: [0, 'Cargo weight cannot be negative']
    },
    // Planned road or manual distance in kilometres (km)
    plannedDistance: {
      type: Number,
      default: 0,
      min: [0, 'Planned distance cannot be negative']
    },
    // Estimated road travel duration in minutes (min), null for manual planning
    estimatedDuration: {
      type: Number,
      min: [0, 'Estimated duration cannot be negative'],
      default: null
    },
    routeGeometry: {
      type: routeGeometrySchema,
      default: null
    },
    routingProvider: {
      type: String,
      trim: true,
      maxlength: [50, 'Routing provider identifier cannot exceed 50 characters'],
      default: null
    },
    routeCalculatedAt: {
      type: Date,
      default: null
    },
    // Vehicle odometer at dispatch in kilometres (km)
    initialOdometer: {
      type: Number,
      min: [0, 'Initial odometer reading cannot be negative'],
      default: null
    },
    // Vehicle odometer at completion in kilometres (km)
    finalOdometer: {
      type: Number,
      min: [0, 'Final odometer reading cannot be negative'],
      default: null
    },
    // Actual travelled distance (finalOdometer - initialOdometer) in kilometres (km)
    actualDistance: {
      type: Number,
      min: [0, 'Actual travelled distance cannot be negative'],
      default: null
    },
    // Fuel consumed in litres (L)
    fuelConsumed: {
      type: Number,
      default: 0,
      min: [0, 'Fuel consumed cannot be negative']
    },
    // Optional actual trip revenue in INR (null when unrecorded; never defaulted to zero)
    actualRevenue: {
      type: Number,
      default: null,
      min: [0, 'Actual revenue cannot be negative']
    },
    dispatchedAt: {
      type: Date,
      default: null
    },
    completedAt: {
      type: Date,
      default: null
    },
    cancelledAt: {
      type: Date,
      default: null
    },
    cancellationReason: {
      type: String,
      trim: true,
      maxlength: [500, 'Cancellation reason cannot exceed 500 characters'],
      default: null
    },
    status: {
      type: String,
      enum: {
        values: ['Draft', 'Dispatched', 'Completed', 'Cancelled'],
        message: '{VALUE} is not a valid trip status'
      },
      default: 'Draft',
      required: true
    }
  },
  {
    timestamps: true
  }
);

// Indexes for dispatch lookups and active trips
tripSchema.index({ status: 1 });
tripSchema.index({ vehicle: 1, status: 1 });
tripSchema.index({ driver: 1, status: 1 });

const Trip = mongoose.model('Trip', tripSchema);

export default Trip;

