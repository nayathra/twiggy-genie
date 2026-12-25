import { Router } from "express";
import { z } from "zod";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { User } from "../models/User.js";

export const authRouter = Router();

const profileSchema = z.object({
  address: z.string().trim().max(250).optional().default(""),
  diet: z.enum(["veg", "jain", "eggetarian", "nonveg"]),
  allergens: z.array(z.string().trim().min(1).max(60)).default([]),
  city: z.string().trim().min(1).max(100),
  budget: z.number().finite().min(0).max(100000).default(500)
});

const registerSchema = z.object({
  email: z.string().trim().email().max(254),
  password: z.string().min(8).max(72),
  profile: profileSchema
});

const loginSchema = z.object({
  email: z.string().trim().email().max(254),
  password: z.string().min(1).max(72)
});

function createToken(userId: string): string {
  const secret = process.env.JWT_SECRET;

  if (!secret || secret.length < 32) {
    throw new Error("JWT_SECRET is not configured correctly");
  }

  return jwt.sign({}, secret, {
    subject: userId,
    expiresIn: "24h",
    algorithm: "HS256"
  });
}

authRouter.post("/register", async (req, res) => {
  const result = registerSchema.safeParse(req.body);

  if (!result.success) {
    return res.status(400).json({
      error: "Invalid registration details",
      details: result.error.issues
    });
  }

  const email = result.data.email.toLowerCase();
  const password = result.data.password;

  if (Buffer.byteLength(password, "utf8") > 72) {
    return res.status(400).json({
      error: "Password must not exceed 72 UTF-8 bytes"
    });
  }

  try {
    const existingUser = await User.findOne({ email });

    if (existingUser) {
      return res.status(409).json({
        error: "An account with this email already exists"
      });
    }

    const passwordHash = await bcrypt.hash(password, 12);

    const profile = {
      ...result.data.profile,
      allergens: result.data.profile.allergens.map(item =>
        item.toLowerCase()
      )
    };

    const user = await User.create({
      email,
      passwordHash,
      profile
    });

    const token = createToken(user._id.toString());

    return res.status(201).json({
      token,
      user: {
        id: user._id.toString(),
        email: user.email,
        profile: user.profile
      }
    });
  } catch (error) {
    if (
      error &&
      typeof error === "object" &&
      "code" in error &&
      error.code === 11000
    ) {
      return res.status(409).json({
        error: "An account with this email already exists"
      });
    }

    console.error("Registration failed:", error);

    return res.status(500).json({
      error: "Registration failed"
    });
  }
});

authRouter.post("/login", async (req, res) => {
  const result = loginSchema.safeParse(req.body);

  if (!result.success) {
    return res.status(400).json({
      error: "Invalid login details"
    });
  }

  try {
    const email = result.data.email.toLowerCase();

    const user = await User.findOne({ email })
      .select("+passwordHash");

    if (
      !user ||
      !user.passwordHash ||
      !(await bcrypt.compare(result.data.password, user.passwordHash))
    ) {
      return res.status(401).json({
        error: "Invalid email or password"
      });
    }

    const token = createToken(user._id.toString());

    return res.status(200).json({
      token,
      user: {
        id: user._id.toString(),
        email: user.email,
        profile: user.profile
      }
    });
  } catch (error) {
    console.error("Login failed:", error);

    return res.status(500).json({
      error: "Login failed"
    });
  }
});
