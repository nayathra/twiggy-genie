import { Schema, model } from "mongoose";

const dishSchema = new Schema({
  id: { type: String, required: true, unique: true, index: true },
  restaurant_id: { type: String, required: true, index: true },
  name: { type: String, required: true },
  veg_type: {
    type: String,
    enum: ["veg", "egg", "nonveg"],
    required: true
  },
  jain_friendly: { type: Boolean, required: true },
  // Dataset contains 430 dishes with spice_level = 0.
  spice_level: { type: Number, min: 0, max: 5, required: true },
  allergens: { type: [String], default: [] },
  price: { type: Number, required: true },
  prep_minutes: { type: Number, required: true },
  rating: { type: Number, required: true }
}, {
  timestamps: true,
  collection: "dishes"
});

dishSchema.index({ restaurant_id: 1, veg_type: 1 });
dishSchema.index({ price: 1, spice_level: 1 });

export const Dish = model("Dish", dishSchema);
