import { Schema, model } from "mongoose";

const restaurantSchema = new Schema({
  id: { type: String, required: true, unique: true, index: true },
  name: { type: String, required: true },
  city: { type: String, required: true, index: true },
  cuisine: { type: String, required: true },
  description: { type: String, default: "" },
  lat: { type: Number, required: true },
  lng: { type: Number, required: true },
  rating: { type: Number, required: true },
  open_hours: { type: String, required: true },
  is_open: { type: Boolean, required: true, index: true },
  price_band: { type: Number, required: true }
}, {
  timestamps: true,
  collection: "restaurants"
});

restaurantSchema.index({ city: 1, is_open: 1 });

export const Restaurant = model("Restaurant", restaurantSchema);
