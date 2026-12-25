import "dotenv/config";
import express from "express";
import cors from "cors";
import mongoose from "mongoose";

import { toNodeHandler } from "@modelcontextprotocol/node";

import { connectDatabase } from "./config/database.js";
import { evalRouter } from "./routes/eval.js";
import { authRouter } from "./routes/auth.js";
import { cartRouter } from "./routes/cart.js";
import { ordersRouter } from "./routes/orders.js";
import { restaurantsRouter } from "./routes/restaurants.js";
import { orderLifecycleRouter } from "./routes/orderLifecycle.js";
import { chatRouter } from "./routes/chat.js";

import { requireAuth } from "./middleware/auth.js";

import {
  mcpAuthMiddleware,
  mcpHostGuard
} from "../../mcp/src/auth.js";

import {
  twiggyMcpHandler
} from "../../mcp/src/server.js";

import {
  startOrderSimulator
} from "./services/orderSimulator.js";

const app = express();

app.use(cors());
app.use(express.json({ limit: "1mb" }));

// Existing health endpoint.
app.get("/health", (_req, res) => {
  return res.json({
    status: "ok",
    service: "twiggy-genie-api",
    database: mongoose.connection.readyState === 1
      ? "connected"
      : "disconnected",
    mcp: "available at /mcp"
  });
});

// Existing Commerce API.
app.use("/api/eval", evalRouter);
app.use("/api/auth", authRouter);
app.use("/api/cart", cartRouter);
app.use("/api/restaurants", restaurantsRouter);

// Register lifecycle routes before the general order routes.
app.use("/api/orders", orderLifecycleRouter);
app.use("/api/orders", ordersRouter);
app.use("/api/chat", chatRouter);

app.get("/api/me", requireAuth, (_req, res) => {
  return res.json({
    userId: res.locals.auth.userId,
    profile: res.locals.auth.profile
  });
});

// Remote MCP Streamable HTTP endpoint.
const mcpNodeHandler = toNodeHandler(twiggyMcpHandler);

app.all(
  "/mcp",
  mcpHostGuard,
  mcpAuthMiddleware,
  (req, res) => {
    void mcpNodeHandler(req, res, req.body);
  }
);

const PORT = Number(process.env.PORT) || 4000;

async function startServer(): Promise<void> {
  await connectDatabase();

  await startOrderSimulator();

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Twiggy API running at http://localhost:${PORT}`);
    console.log(`Twiggy MCP available at http://localhost:${PORT}/mcp`);
  });
}

startServer().catch((error: unknown) => {
  console.error("Failed to start Twiggy API:", error);
  process.exit(1);
});
