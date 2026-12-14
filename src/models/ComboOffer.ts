import mongoose, { Document, Model, Schema } from 'mongoose';
import './Product';

export type ComboDeliveryType = 'free' | 'flat' | 'zone';

export interface IComboOffer extends Document {
  name: string;
  slug: string;
  subtitle?: string;
  description?: string;
  cardImage?: string;
  bannerImage?: string;
  comboPrice: number;
  compareAtPrice?: number;
  requiredQuantity: number;
  products: mongoose.Types.ObjectId[];
  deliveryType: ComboDeliveryType;
  flatDeliveryCharge: number;
  deliveryChargeInsideDhaka: number;
  deliveryChargeOutsideDhaka: number;
  highlights: string[];
  metaTitle?: string;
  metaDescription?: string;
  isActive: boolean;
  displayOrder: number;
  createdAt: Date;
  updatedAt: Date;
}

const ComboOfferSchema: Schema<IComboOffer> = new Schema(
  {
    name: { type: String, required: true, trim: true },
    slug: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      index: true,
    },
    subtitle: { type: String, trim: true, default: '' },
    description: { type: String, trim: true, default: '' },
    cardImage: { type: String, trim: true, default: '' },
    bannerImage: { type: String, trim: true, default: '' },
    comboPrice: { type: Number, required: true, min: [0, 'Combo price cannot be negative'] },
    compareAtPrice: { type: Number, min: [0, 'Compare price cannot be negative'] },
    requiredQuantity: {
      type: Number,
      required: true,
      min: [1, 'Required quantity must be at least 1'],
      default: 3,
    },
    products: [
      {
        type: Schema.Types.ObjectId,
        ref: 'Product',
        required: true,
      },
    ],
    deliveryType: {
      type: String,
      enum: ['free', 'flat', 'zone'],
      default: 'free',
    },
    flatDeliveryCharge: { type: Number, default: 0, min: 0 },
    deliveryChargeInsideDhaka: { type: Number, default: 60, min: 0 },
    deliveryChargeOutsideDhaka: { type: Number, default: 120, min: 0 },
    highlights: [{ type: String, trim: true }],
    metaTitle: { type: String, trim: true, default: '' },
    metaDescription: { type: String, trim: true, default: '' },
    isActive: { type: Boolean, default: true, index: true },
    displayOrder: { type: Number, default: 0 },
  },
  { timestamps: true }
);

ComboOfferSchema.index({ isActive: 1, displayOrder: 1, createdAt: -1 });
ComboOfferSchema.index({ products: 1, isActive: 1 });

const ComboOffer: Model<IComboOffer> =
  mongoose.models.ComboOffer || mongoose.model<IComboOffer>('ComboOffer', ComboOfferSchema);

export default ComboOffer;
