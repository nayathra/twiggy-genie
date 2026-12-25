import { Schema, model } from "mongoose";

const profileSchema = new Schema({
  address: { type: String, default: "" },
  diet: {
    type: String,
    enum: ["veg", "jain", "eggetarian", "nonveg"],
    required: true
  },
  allergens: { type: [String], default: [] },
  city: { type: String, required: true },
  budget: { type: Number, min: 0, default: 500 }
}, { _id: false });

const userSchema = new Schema({
  email: {
    type: String,
    lowercase: true,
    trim: true,
    unique: true,
    sparse: true
  },
  passwordHash: { type: String, select: false },
  profile: { type: profileSchema, required: true }
}, {
  timestamps: true,
  collection: "users"
});

export const User = model("User", userSchema);
