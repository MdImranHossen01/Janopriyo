import mongoose, { Document, Model, Schema } from 'mongoose';

export interface IActivityChange {
  field: string;
  label: string;
  from: unknown;
  to: unknown;
}

export interface IActivityLog extends Document {
  userId?: mongoose.Types.ObjectId;
  userName?: string;
  userEmail?: string;
  role?: string;
  action: string;                            // e.g. 'LOGIN', 'LOGOUT', 'CREATE_PRODUCT', 'UPDATE_ORDER_STATUS'
  resource: string;                          // e.g. 'Auth', 'Product', 'Order', 'Courier', 'Settings'
  resourceId?: string;
  summary?: string;                          // Human-readable 1-line summary
  method?: string;                           // POST, PUT, PATCH, DELETE, AUTH
  changes?: IActivityChange[];               // Structured Before -> After field diffs
  details?: Record<string, unknown>;
  ip?: string;
  userAgent?: string;
  device?: string;
  success: boolean;
  errorMessage?: string;
  createdAt: Date;
}

const ActivityLogSchema: Schema<IActivityLog> = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User' },
    userName: { type: String },
    userEmail: { type: String },
    role: { type: String },
    action: { type: String, required: true },
    resource: { type: String, required: true },
    resourceId: { type: String },
    summary: { type: String },
    method: { type: String },
    changes: { type: Schema.Types.Mixed },
    details: { type: Schema.Types.Mixed },
    ip: { type: String },
    userAgent: { type: String },
    device: { type: String },
    success: { type: Boolean, default: true },
    errorMessage: { type: String },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
  }
);

ActivityLogSchema.index({ userId: 1, createdAt: -1 });
ActivityLogSchema.index({ role: 1, createdAt: -1 });
ActivityLogSchema.index({ resource: 1, createdAt: -1 });
ActivityLogSchema.index({ action: 1, createdAt: -1 });
ActivityLogSchema.index({ createdAt: -1 });

// Auto-delete logs older than 90 days
ActivityLogSchema.index({ createdAt: 1 }, { expireAfterSeconds: 60 * 60 * 24 * 90 });

const ActivityLog: Model<IActivityLog> =
  mongoose.models.ActivityLog ||
  mongoose.model<IActivityLog>('ActivityLog', ActivityLogSchema);

export default ActivityLog;
