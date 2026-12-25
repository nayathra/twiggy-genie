import { Router } from "express";
import { Cart } from "../models/Cart.js";
import { requireAuth } from "../middleware/auth.js";

export const cartRouter = Router();

cartRouter.use(requireAuth);

// Create the authenticated user's cart, or return their existing cart.
cartRouter.post("/", async (_req, res) => {
  try {
    const userId = res.locals.auth.userId;

    const cart = await Cart.findOneAndUpdate(
      { userId },
      {
        $setOnInsert: {
          userId,
          items: [],
          total: 0
        }
      },
      {
        upsert: true,
        new: true,
        runValidators: true,
        setDefaultsOnInsert: true
      }
    ).lean();

    return res.status(200).json({ cart });
  } catch (error) {
    console.error("Cart creation failed:", error);
    return res.status(500).json({ error: "Could not create cart" });
  }
});

// Retrieve only the authenticated user's cart.
cartRouter.get("/", async (_req, res) => {
  try {
    const userId = res.locals.auth.userId;

    const cart = await Cart.findOne({ userId }).lean();

    return res.json({ cart });
  } catch (error) {
    console.error("Cart retrieval failed:", error);
    return res.status(500).json({ error: "Could not retrieve cart" });
  }
});

// Clear only the authenticated user's cart.
cartRouter.delete("/", async (_req, res) => {
  try {
    const userId = res.locals.auth.userId;

    const cart = await Cart.findOneAndUpdate(
      { userId },
      { $set: { items: [], total: 0 } },
      { new: true }
    ).lean();

    return res.json({ cart });
  } catch (error) {
    console.error("Cart clearing failed:", error);
    return res.status(500).json({ error: "Could not clear cart" });
  }
});
