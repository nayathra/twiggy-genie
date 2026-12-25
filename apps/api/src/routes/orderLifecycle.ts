import { Router } from "express";
import mongoose from "mongoose";
import { Order } from "../models/Order.js";
import { requireAuth } from "../middleware/auth.js";

export const orderLifecycleRouter = Router();

orderLifecycleRouter.use(requireAuth);

const validObjectId = (value: string): boolean =>
  mongoose.Types.ObjectId.isValid(value);

// Track an authenticated user's own order.
orderLifecycleRouter.get("/:orderId/track", async (req, res) => {
  try {
    const userId = res.locals.auth.userId;
    const { orderId } = req.params;

    if (!validObjectId(orderId)) {
      return res.status(404).json({ error: "Order not found" });
    }

    const order = await Order.findOne({
      _id: orderId,
      userId
    }).lean();

    if (!order) {
      return res.status(404).json({ error: "Order not found" });
    }

    return res.json({
      orderId: order._id,
      status: order.status,
      statusUpdatedAt: order.statusUpdatedAt,
      updatedAt: order.updatedAt
    });
  } catch (error) {
    console.error("Order tracking failed:", error);
    return res.status(500).json({ error: "Could not track order" });
  }
});

// Cancellation is allowed until the order goes out for delivery.
orderLifecycleRouter.post("/:orderId/cancel", async (req, res) => {
  try {
    const userId = res.locals.auth.userId;
    const { orderId } = req.params;

    if (!validObjectId(orderId)) {
      return res.status(404).json({ error: "Order not found" });
    }

    const order = await Order.findOneAndUpdate(
      {
        _id: orderId,
        userId,
        status: {
          $in: ["PLACED", "ACCEPTED", "PREPARING"]
        }
      },
      {
        $set: {
          status: "CANCELLED",
          statusUpdatedAt: new Date()
        }
      },
      { new: true }
    ).lean();

    if (order) {
      return res.json({
        message: "Order cancelled successfully",
        order
      });
    }

    const existingOrder = await Order.findOne({
      _id: orderId,
      userId
    }).select("status").lean();

    if (!existingOrder) {
      return res.status(404).json({ error: "Order not found" });
    }

    return res.status(409).json({
      error: `Order cannot be cancelled at status ${existingOrder.status}`,
      status: existingOrder.status
    });
  } catch (error) {
    console.error("Order cancellation failed:", error);
    return res.status(500).json({ error: "Could not cancel order" });
  }
});
