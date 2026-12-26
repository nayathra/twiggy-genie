import { Router } from "express";
import { z } from "zod";
import jwt from "jsonwebtoken";
import { User } from "../models/User.js";

export const evalRouter = Router();

const profileSchema = z.object({
  diet: z.enum(["veg", "jain", "eggetarian", "nonveg"]),
  allergens: z.array(z.string().trim().min(1).max(60)).default([]),
  city: z.string().trim().min(1).max(100),
  budget: z.number().finite().min(0).max(100000),
  address: z.string().trim().max(250).optional()
});

evalRouter.post("/token", async (req, res) => {
  // This helper creates disposable users and is intended for local evaluation.
  // Do not expose it in production unless it is explicitly enabled.
  if (
    process.env.NODE_ENV === "production" &&
    process.env.ENABLE_EVAL_ENDPOINT !== "true"
  ) {
    return res.status(404).json({ error: "Not found" });
  }

  const secret = process.env.JWT_SECRET;

  if (!secret || secret.length < 32) {
    return res.status(500).json({
      error: "Authentication is not configured correctly"
    });
  }

  // Accept the required direct profile format and { profile: ... }.
  const candidate =
    req.body && typeof req.body === "object" && "profile" in req.body
      ? req.body.profile
      : req.body;

  const result = profileSchema.safeParse(candidate);

  if (!result.success) {
    return res.status(400).json({
      error: "Invalid user profile",
      details: result.error.issues.map(issue => ({
        field: issue.path.join("."),
        message: issue.message
      }))
    });
  }

  try {
    const profile = {
      ...result.data,
      allergens: result.data.allergens.map(item =>
        item.trim().toLowerCase()
      )
    };

    // Every evaluation request creates a fresh user.
    const user = await User.create({ profile });

    const token = jwt.sign(
      {},
      secret,
      {
        subject: user._id.toString(),
        expiresIn: "24h"
      }
    );

    return res.status(201).json({ token });
  } catch (error) {
    console.error("Evaluation token creation failed:", error);

    return res.status(500).json({
      error: "Could not create evaluation user"
    });
  }
});
