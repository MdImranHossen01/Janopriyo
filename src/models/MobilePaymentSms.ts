import mongoose, { Schema, Document } from 'mongoose';

export interface IMobilePaymentSms extends Document {
  provider: 'bKash' | 'Nagad' | 'Rocket';
  amount: number;
  trxId: string;
  senderNumber?: string;
  rawSender?: string;
  rawText: string;
  matchedOrderId?: mongoose.Types.ObjectId;
  status: 'unmatched' | 'verified';
  receivedByAdminId?: mongoose.Types.ObjectId;
  receivedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const MobilePaymentSmsSchema = new Schema<IMobilePaymentSms>(
  {
    provider: {
      type: String,
      enum: ['bKash', 'Nagad', 'Rocket'],
      required: true,
      index: true,
    },
    amount: { type: Number, required: true },
    trxId: { type: String, required: true, unique: true, index: true },
    senderNumber: { type: String, index: true },
    rawSender: { type: String },
    rawText: { type: String, required: true },
    matchedOrderId: { type: Schema.Types.ObjectId, ref: 'Order' },
    status: {
      type: String,
      enum: ['unmatched', 'verified'],
      default: 'unmatched',
      index: true,
    },
    receivedByAdminId: { type: Schema.Types.ObjectId, ref: 'User' },
    receivedAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

export default mongoose.models.MobilePaymentSms ||
  mongoose.model<IMobilePaymentSms>('MobilePaymentSms', MobilePaymentSmsSchema);
