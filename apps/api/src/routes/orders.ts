import { Router } from "express";
import mongoose from "mongoose";
import { Order } from "../models/Order.js";
import { requireAuth } from "../middleware/auth.js";

export const ordersRouter = Router();

ordersRouter.use(requireAuth);

// List only orders belonging to the authenticated user.
ordersRouter.get("/", async (_req, res) => {
  try {
    const userId = res.locals.auth.userId;

    const orders = await Order.find({ userId })
      .sort({ createdAt: -1 })
      .limit(50)
      .lean();

    return res.json({ orders });
  } catch (error) {
    console.error("Order listing failed:", error);
    return res.status(500).json({ error: "Could not retrieve orders" });
  }
});

// Find an order using BOTH its ID and authenticated ownership.
ordersRouter.get("/:orderId", async (req, res) => {
  try {
    const userId = res.locals.auth.userId;
    const orderId = req.params.orderId;

    if (!mongoose.Types.ObjectId.isValid(orderId)) {
      return res.status(404).json({ error: "Order not found" });
    }

    const order = await Order.findOne({
      _id: orderId,
      userId
    }).lean();

    if (!order) {
      return res.status(404).json({ error: "Order not found" });
    }

    return res.json({ order });
  } catch (error) {
    console.error("Order retrieval failed:", error);
    return res.status(500).json({ error: "Could not retrieve order" });
  }
});
