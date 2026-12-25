import { Order } from "../models/Order.js";
import type { Types } from "mongoose";

const transitions: Record<string, string> = {
  PLACED: "ACCEPTED",
  ACCEPTED: "PREPARING",
  PREPARING: "OUT_FOR_DELIVERY",
  OUT_FOR_DELIVERY: "DELIVERED"
};

const activeStatuses = [
  "PLACED",
  "ACCEPTED",
  "PREPARING",
  "OUT_FOR_DELIVERY"
];

interface SimulatorOrder {
  _id: Types.ObjectId;
  status: string;
}

const stepMs = Math.max(
  5000,
  Number(process.env.ORDER_SIMULATOR_STEP_MS) || 10000
);

const pollMs = 2000;

async function advanceOrders(): Promise<void> {
  const now = new Date();
  const cutoff = new Date(now.getTime() - stepMs);

  const dueOrders = await Order.collection
    .find({
      status: { $in: activeStatuses },
      statusUpdatedAt: { $lte: cutoff }
    })
    .project({
      _id: 1,
      status: 1
    })
    .limit(100)
    .toArray() as unknown as SimulatorOrder[];

  for (const order of dueOrders) {
    const currentStatus = order.status;
    const nextStatus = transitions[currentStatus];

    if (!nextStatus) continue;

    const result = await Order.collection.updateOne(
      {
        _id: order._id,
        status: currentStatus,
        statusUpdatedAt: { $lte: cutoff }
      },
      {
        $set: {
          status: nextStatus,
          statusUpdatedAt: now,
          updatedAt: now
        }
      }
    );

    if (result.modifiedCount === 1) {
      console.log(
        `Order ${String(order._id)}: ${currentStatus} -> ${nextStatus}`
      );
    }
  }
}

export async function startOrderSimulator(): Promise<void> {
  await Order.collection.updateMany(
    {
      status: { $in: activeStatuses },
      statusUpdatedAt: { $exists: false }
    },
    {
      $set: {
        statusUpdatedAt: new Date()
      }
    }
  );

  let running = false;

  const timer = setInterval(() => {
    if (running) return;

    running = true;

    void advanceOrders()
      .catch(error => {
        console.error("Order simulator error:", error);
      })
      .finally(() => {
        running = false;
      });
  }, pollMs);

  timer.unref();

  console.log(
    `Order simulator started. Each status lasts approximately ${stepMs / 1000} seconds.`
  );
}
