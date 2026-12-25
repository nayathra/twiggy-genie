import "dotenv/config";
import express from "express";
import cors from "cors";
import mongoose from "mongoose";

import { connectDatabase } from "./config/database.js";
import { evalRouter } from "./routes/eval.js";
import { authRouter } from "./routes/auth.js";
import { cartRouter } from "./routes/cart.js";
import { ordersRouter } from "./routes/orders.js";
import { restaurantsRouter } from "./routes/restaurants.js";
import { orderLifecycleRouter } from "./routes/orderLifecycle.js";
import { requireAuth } from "./middleware/auth.js";
import { startOrderSimulator } from "./services/orderSimulator.js";

const app = express();

app.use(cors());
app.use(express.json({ limit: "1mb" }));

app.get("/health", (_req, res) => {
  return res.json({
    status: "ok",
    service: "twiggy-genie-api",
    database: mongoose.connection.readyState === 1
      ? "connected"
      : "disconnected"
  });
});

app.use("/api/eval", evalRouter);
app.use("/api/auth", authRouter);
app.use("/api/cart", cartRouter);
app.use("/api/restaurants", restaurantsRouter);

// Register lifecycle routes before general order routes.
app.use("/api/orders", orderLifecycleRouter);
app.use("/api/orders", ordersRouter);

app.get("/api/me", requireAuth, (_req, res) => {
  return res.json({
    userId: res.locals.auth.userId,
    profile: res.locals.auth.profile
  });
});

const PORT = Number(process.env.PORT) || 4000;

async function startServer(): Promise<void> {
  await connectDatabase();

  await startOrderSimulator();

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Twiggy API running at http://localhost:${PORT}`);
  });
}

startServer().catch((error: unknown) => {
  console.error("Failed to start Twiggy API:", error);
  process.exit(1);
});
