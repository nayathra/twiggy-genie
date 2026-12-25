import type { RequestHandler } from "express";
import jwt, { type JwtPayload } from "jsonwebtoken";
import mongoose from "mongoose";
import { User } from "../models/User.js";

export const requireAuth: RequestHandler = async (req, res, next) => {
  const authorization = req.header("authorization");
  const parts = authorization?.trim().split(/\s+/) ?? [];

  if (parts.length !== 2 || parts[0] !== "Bearer") {
    res.status(401).json({ error: "Bearer token required" });
    return;
  }

  const secret = process.env.JWT_SECRET;

  if (!secret || secret.length < 32) {
    res.status(500).json({ error: "Authentication is not configured" });
    return;
  }

  let payload: string | JwtPayload;

  try {
    payload = jwt.verify(parts[1], secret, {
      algorithms: ["HS256"]
    });
  } catch {
    res.status(401).json({ error: "Invalid or expired token" });
    return;
  }

  if (
    typeof payload === "string" ||
    typeof payload.sub !== "string" ||
    !mongoose.Types.ObjectId.isValid(payload.sub)
  ) {
    res.status(401).json({ error: "Invalid token subject" });
    return;
  }

  try {
    const user = await User.findById(payload.sub)
      .select("_id profile")
      .lean();

    if (!user) {
      res.status(401).json({ error: "User not found" });
      return;
    }

    res.locals.auth = {
      userId: user._id.toString(),
      profile: user.profile
    };

    next();
  } catch (error) {
    console.error("Authentication lookup failed:", error);
    res.status(500).json({ error: "Authentication failed" });
  }
};
