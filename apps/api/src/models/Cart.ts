import { Schema, model } from "mongoose";

const cartItemSchema = new Schema({
  dishId: { type: String, required: true },
  restaurantId: { type: String, required: true },
  name: { type: String, required: true },
  quantity: { type: Number, required: true, min: 1 },
  unitPrice: { type: Number, required: true, min: 0 }
}, { _id: false });

const cartSchema = new Schema({
  userId: {
    type: Schema.Types.ObjectId,
    ref: "User",
    required: true,
    unique: true,
    index: true
  },
  items: {
    type: [cartItemSchema],
    default: []
  },
  total: {
    type: Number,
    min: 0,
    default: 0
  }
}, {
  timestamps: true,
  collection: "carts"
});

export const Cart = model("Cart", cartSchema);
