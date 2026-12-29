import mongoose, { Schema, Document } from 'mongoose';

export interface ICallLog extends Document {
  adminId: mongoose.Types.ObjectId;
  adminName: string;
  adminEmail: string;
  adminPhone?: string;
  customerPhone: string;
  customerName?: string;
  conversationId?: mongoose.Types.ObjectId;
  orderId?: mongoose.Types.ObjectId;
  direction: 'outbound' | 'inbound';
  status: 'initiated' | 'ringing' | 'answered' | 'missed' | 'rejected' | 'no_answer' | 'failed';
  durationSeconds: number;
  note?: string;
  dispatchedToDevice?: boolean;
  startedAt?: Date;
  endedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const CallLogSchema = new Schema<ICallLog>(
  {
    adminId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    adminName: { type: String, required: true },
    adminEmail: { type: String, required: true },
    adminPhone: { type: String },
    customerPhone: { type: String, required: true, index: true },
    customerName: { type: String },
    conversationId: { type: Schema.Types.ObjectId, ref: 'ChatConversation', index: true },
    orderId: { type: Schema.Types.ObjectId, ref: 'Order', index: true },
    direction: { type: String, enum: ['outbound', 'inbound'], default: 'outbound' },
    status: {
      type: String,
      enum: ['initiated', 'ringing', 'answered', 'missed', 'rejected', 'no_answer', 'failed'],
      default: 'initiated',
      index: true,
    },
    durationSeconds: { type: Number, default: 0 },
    note: { type: String, default: '' },
    dispatchedToDevice: { type: Boolean, default: false },
    startedAt: { type: Date },
    endedAt: { type: Date },
  },
  { timestamps: true }
);

CallLogSchema.index({ createdAt: -1 });
CallLogSchema.index({ customerPhone: 1, createdAt: -1 });

export default mongoose.models.CallLog || mongoose.model<ICallLog>('CallLog', CallLogSchema);
