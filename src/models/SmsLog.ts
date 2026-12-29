import mongoose, { Schema, Document } from 'mongoose';

export interface ISmsLog extends Document {
  adminId: mongoose.Types.ObjectId;
  adminName: string;
  adminEmail: string;
  adminPhone?: string;
  customerPhone: string;
  customerName?: string;
  message: string;
  conversationId?: mongoose.Types.ObjectId;
  chatMessageId?: mongoose.Types.ObjectId;
  orderId?: mongoose.Types.ObjectId;
  status: 'queued' | 'sent' | 'failed';
  error?: string;
  dispatchedToDevice?: boolean;
  sentAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const SmsLogSchema = new Schema<ISmsLog>(
  {
    adminId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    adminName: { type: String, required: true },
    adminEmail: { type: String, required: true },
    adminPhone: { type: String },
    customerPhone: { type: String, required: true, index: true },
    customerName: { type: String },
    message: { type: String, required: true },
    conversationId: { type: Schema.Types.ObjectId, ref: 'ChatConversation', index: true },
    chatMessageId: { type: Schema.Types.ObjectId, ref: 'ChatMessage' },
    orderId: { type: Schema.Types.ObjectId, ref: 'Order', index: true },
    status: {
      type: String,
      enum: ['queued', 'sent', 'failed'],
      default: 'queued',
      index: true,
    },
    error: { type: String },
    dispatchedToDevice: { type: Boolean, default: false },
    sentAt: { type: Date },
  },
  { timestamps: true }
);

SmsLogSchema.index({ createdAt: -1 });

export default mongoose.models.SmsLog || mongoose.model<ISmsLog>('SmsLog', SmsLogSchema);
