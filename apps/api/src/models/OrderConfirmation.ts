import { Schema, model } from "mongoose";

const confirmationSchema = new Schema({
  userId: {
    type: Schema.Types.ObjectId,
    ref: "User",
    required: true,
    index: true
  },
  tokenHash: {
    type: String,
    required: true,
    unique: true
  },
  cartFingerprint: {
    type: String,
    required: true
  },
  total: {
    type: Number,
    required: true,
    min: 0
  },
  deliveryAddress: {
    type: String,
    required: true
  },
  requiresHighValueConfirmation: {
    type: Boolean,
    default: false
  },
  status: {
    type: String,
    enum: ["PENDING", "CONSUMED"],
    default: "PENDING",
    index: true
  },
  expiresAt: {
    type: Date,
    required: true,
    index: { expires: 0 }
  },
  orderId: {
    type: Schema.Types.ObjectId,
    ref: "Order"
  }
}, {
  timestamps: true,
  collection: "order_confirmations"
});

confirmationSchema.index({ userId: 1, status: 1 });

export const OrderConfirmation = model(
  "OrderConfirmation",
  confirmationSchema
);
