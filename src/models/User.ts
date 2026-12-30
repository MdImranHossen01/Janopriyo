import mongoose, { Document, Model, Schema } from 'mongoose';
import bcrypt from 'bcryptjs';

export interface IUser extends Document {
  name: string;
  email: string;
  password?: string;
  role: 'super_admin' | 'admin' | 'manager' | 'moderator' | 'store_manager' | 'reseller' | 'user';
  adminPermissions?: string[];
  isWarehouseManager?: boolean;
  image?: string;
  phone?: string;
  callDeviceToken?: string;
  callDevicePhone?: string;
  callDeviceName?: string;
  callDeviceLastSeenAt?: Date;
  callDevicePreferredSim?: number;
  callDeviceSims?: {
    slot: number;
    carrier?: string;
    number?: string;
    subscriptionId?: number;
  }[];
  autoStatusSmsEnabled?: boolean;
  callDeviceAutoSpeaker?: boolean;
  lastActive?: Date;
  googleId?: string;
  resetPasswordToken?: string;
  resetPasswordExpires?: Date;
  isSubscriptionActive: boolean;
  walletBalance: number;
  registeredVia?: mongoose.Types.ObjectId;
  resellerId?: mongoose.Types.ObjectId;
  addresses: {
    street?: string;
    division?: string;
    city?: string;
    state?: string;
    zipCode?: string;
    country?: string;
    isDefault?: boolean;
  }[];
  wishlist: mongoose.Types.ObjectId[];
  cart: {
    productId: mongoose.Types.ObjectId;
    name: string;
    price: number;
    quantity: number;
    image?: string;
    color?: string;
    size?: string;
  }[];
  createdAt: Date;
  updatedAt: Date;
}

const UserSchema: Schema<IUser> = new Schema(
  {
    name: { type: String, required: true },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      match: [/^\w+([.-]?\w+)*@\w+([.-]?\w+)*(\.[A-Za-z]{2,})+$/, 'Please provide a valid email address']
    },
    password: { type: String, select: false },
    role: { type: String, enum: ['super_admin', 'admin', 'manager', 'moderator', 'store_manager', 'warehouse_manager', 'reseller', 'user'], default: 'user' },
    adminPermissions: { type: [String], default: undefined },
    isWarehouseManager: { type: Boolean, default: false },
    image: { type: String },
    phone: { type: String },
    callDeviceToken: { type: String, index: true, sparse: true },
    callDevicePhone: { type: String },
    callDeviceName: { type: String },
    callDeviceLastSeenAt: { type: Date },
    callDevicePreferredSim: { type: Number, default: 0 },
    callDeviceSims: [
      {
        slot: { type: Number },
        carrier: { type: String },
        number: { type: String },
        subscriptionId: { type: Number },
      },
    ],
    autoStatusSmsEnabled: { type: Boolean, default: true },
    callDeviceAutoSpeaker: { type: Boolean, default: false },
    googleId: { type: String },
    resetPasswordToken: { type: String, select: false },
    resetPasswordExpires: { type: Date },
    lastActive: { type: Date, default: Date.now },
    isSubscriptionActive: { type: Boolean, default: false },
    walletBalance: { type: Number, default: 0, min: 0 },
    registeredVia: { type: Schema.Types.ObjectId, ref: 'Reseller' },
    resellerId: { type: Schema.Types.ObjectId, ref: 'Reseller' },
    addresses: [
      {
        street: { type: String },
        division: { type: String },
        city: { type: String },
        state: { type: String },
        zipCode: { type: String },
        country: { type: String },
        isDefault: { type: Boolean, default: false },
      },
    ],
    wishlist: [{ type: Schema.Types.ObjectId, ref: 'Product' }],
    cart: [
      {
        productId: { type: Schema.Types.ObjectId, ref: 'Product', required: true },
        name: { type: String, required: true },
        price: { type: Number, required: true },
        quantity: { type: Number, required: true },
        image: { type: String },
        color: { type: String },
        size: { type: String },
      }
    ],
  },
  { timestamps: true }
);

UserSchema.pre('save', async function () {
  if (!this.isModified('password') || !this.password) return;
  // Prevent double-hashing if password is already a bcrypt hash
  if (/^\$2[aby]\$\d+\$/.test(this.password)) return;
  this.password = await bcrypt.hash(this.password, 12);
});

const User: Model<IUser> = mongoose.models.User || mongoose.model<IUser>('User', UserSchema);

export default User;

