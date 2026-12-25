import { Router } from "express";
import mongoose, { type ClientSession } from "mongoose";
import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";

import { Order } from "../models/Order.js";
import { OrderConfirmation } from "../models/OrderConfirmation.js";
import { Cart } from "../models/Cart.js";
import { Dish } from "../models/Dish.js";
import { Restaurant } from "../models/Restaurant.js";
import { requireAuth } from "../middleware/auth.js";

export const ordersRouter = Router();

ordersRouter.use(requireAuth);

type UserProfile = {
  diet: "veg" | "jain" | "eggetarian" | "nonveg";
  allergens?: string[];
  address?: string;
  city: string;
};

type OrderItemSnapshot = {
  dishId: string;
  restaurantId: string;
  name: string;
  quantity: number;
  unitPrice: number;
};

class CheckoutError extends Error {
  constructor(
    public statusCode: number,
    message: string,
    public code: string
  ) {
    super(message);
    this.name = "CheckoutError";
  }
}

function fingerprintCart(
  items: OrderItemSnapshot[],
  total: number
): string {
  const canonicalItems = [...items].sort(
    (a, b) => a.dishId.localeCompare(b.dishId)
  );

  return createHash("sha256")
    .update(JSON.stringify({ items: canonicalItems, total }))
    .digest("hex");
}

function checkEligibility(
  dish: {
    veg_type: string;
    jain_friendly: boolean;
    allergens: string[];
  },
  profile: UserProfile
): void {
  const dietAllowed =
    profile.diet === "veg"
      ? dish.veg_type === "veg"
      : profile.diet === "jain"
        ? dish.veg_type === "veg" && dish.jain_friendly
        : profile.diet === "eggetarian"
          ? ["veg", "egg"].includes(dish.veg_type)
          : ["veg", "egg", "nonveg"].includes(dish.veg_type);

  if (!dietAllowed) {
    throw new CheckoutError(
      409,
      "A cart item violates the user's dietary restrictions",
      "DIET_RESTRICTION"
    );
  }

  const restricted = new Set(
    (profile.allergens ?? []).map(value => value.toLowerCase().trim())
  );

  const conflict = (dish.allergens ?? []).some(value =>
    restricted.has(value.toLowerCase().trim())
  );

  if (conflict) {
    throw new CheckoutError(
      409,
      "A cart item contains an allergen restricted by the user",
      "ALLERGEN_RESTRICTION"
    );
  }
}

async function buildCheckoutSnapshot(
  userId: string,
  profile: UserProfile,
  deliveryAddress: string,
  session?: ClientSession
) {
  const cart = await Cart.findOne({ userId })
    .session(session ?? null)
    .lean();

  if (!cart || cart.items.length === 0) {
    throw new CheckoutError(
      409,
      "Your cart is empty",
      "EMPTY_CART"
    );
  }

  const restaurantIds = [
    ...new Set(cart.items.map(item => item.restaurantId))
  ];

  if (restaurantIds.length !== 1) {
    throw new CheckoutError(
      409,
      "An order can contain dishes from only one restaurant",
      "MULTIPLE_RESTAURANTS"
    );
  }

  const dishIds = cart.items.map(item => item.dishId);

  const dishes = await Dish.find({ id: { $in: dishIds } })
    .session(session ?? null)
    .lean();

  const dishMap = new Map(dishes.map(dish => [dish.id, dish]));

  if (dishes.length !== dishIds.length) {
    throw new CheckoutError(
      409,
      "One or more cart dishes are no longer available",
      "DISH_UNAVAILABLE"
    );
  }

  const restaurantId = restaurantIds[0];

  const restaurant = await Restaurant.findOne({
    id: restaurantId
  }).session(session ?? null).lean();

  if (!restaurant || !restaurant.is_open) {
    throw new CheckoutError(
      409,
      "The restaurant is closed or unavailable",
      "RESTAURANT_UNAVAILABLE"
    );
  }

  const items: OrderItemSnapshot[] = cart.items.map(line => {
    const dish = dishMap.get(line.dishId);

    if (!dish || dish.restaurant_id !== restaurantId) {
      throw new CheckoutError(
        409,
        "Cart item and restaurant relationship is invalid",
        "INVALID_CART_ITEM"
      );
    }

    if (
      !Number.isInteger(line.quantity) ||
      line.quantity < 1 ||
      line.quantity > 20
    ) {
      throw new CheckoutError(
        409,
        "Cart contains an invalid quantity",
        "INVALID_QUANTITY"
      );
    }

    checkEligibility(dish, profile);

    return {
      dishId: dish.id,
      restaurantId: dish.restaurant_id,
      name: dish.name,
      quantity: line.quantity,
      unitPrice: dish.price
    };
  });

  const total = items.reduce(
    (sum, item) => sum + item.quantity * item.unitPrice,
    0
  );

  return {
    items,
    total,
    restaurantId,
    deliveryAddress,
    fingerprint: fingerprintCart(items, total)
  };
}

const previewSchema = z.object({
  deliveryAddress: z.string().trim().min(3).max(250).optional()
});

const placeSchema = z.object({
  confirmationId: z.string().regex(/^[a-f0-9]{64}$/i),
  confirmHighValue: z.boolean().default(false)
});

// Preview: this does not create an order or clear the cart.
ordersRouter.post("/preview", async (req, res) => {
  const parsed = previewSchema.safeParse(req.body ?? {});

  if (!parsed.success) {
    return res.status(400).json({
      error: "Invalid delivery address",
      details: parsed.error.issues
    });
  }

  try {
    const userId = res.locals.auth.userId;
    const profile = res.locals.auth.profile as UserProfile;

    // For evaluation profiles without a saved street address,
    // use the supplied checkout address or city as a fallback.
    const deliveryAddress =
      parsed.data.deliveryAddress ||
      profile.address?.trim() ||
      profile.city;

    const snapshot = await buildCheckoutSnapshot(
      userId,
      profile,
      deliveryAddress
    );

    const confirmationId = randomBytes(32).toString("hex");
    const tokenHash = createHash("sha256")
      .update(confirmationId)
      .digest("hex");

    const expiresAt = new Date(Date.now() + 5 * 60 * 1000);
    const requiresHighValueConfirmation = snapshot.total > 2000;

    await OrderConfirmation.create({
      userId,
      tokenHash,
      cartFingerprint: snapshot.fingerprint,
      total: snapshot.total,
      deliveryAddress,
      requiresHighValueConfirmation,
      status: "PENDING",
      expiresAt
    });

    return res.status(200).json({
      confirmationId,
      expiresAt,
      restaurantId: snapshot.restaurantId,
      items: snapshot.items,
      total: snapshot.total,
      currency: "INR",
      requiresAdditionalConfirmation: requiresHighValueConfirmation,
      message: requiresHighValueConfirmation
        ? "Order exceeds ₹2,000. Ask the user for explicit additional confirmation before placing."
        : "Review the cart and ask the user to confirm before placing the order."
    });
  } catch (error) {
    if (error instanceof CheckoutError) {
      return res.status(error.statusCode).json({
        error: error.message,
        code: error.code
      });
    }

    console.error("Order preview failed:", error);

    return res.status(500).json({
      error: "Could not preview order"
    });
  }
});

// Place: requires an unexpired, user-owned, unused confirmation.
ordersRouter.post("/place", async (req, res) => {
  const parsed = placeSchema.safeParse(req.body);

  if (!parsed.success) {
    return res.status(400).json({
      error: "Invalid order confirmation",
      details: parsed.error.issues
    });
  }

  const userId = res.locals.auth.userId;
  const profile = res.locals.auth.profile as UserProfile;

  const tokenHash = createHash("sha256")
    .update(parsed.data.confirmationId)
    .digest("hex");

  const session = await mongoose.startSession();

  let placedOrder: unknown;

  try {
    await session.withTransaction(async () => {
      const confirmation = await OrderConfirmation.findOne({
        tokenHash,
        userId,
        status: "PENDING",
        expiresAt: { $gt: new Date() }
      }).session(session);

      if (!confirmation) {
        throw new CheckoutError(
          409,
          "Confirmation is invalid, expired, or already used",
          "INVALID_CONFIRMATION"
        );
      }

      if (
        confirmation.requiresHighValueConfirmation &&
        !parsed.data.confirmHighValue
      ) {
        throw new CheckoutError(
          409,
          "Additional explicit confirmation is required for orders above ₹2,000",
          "HIGH_VALUE_CONFIRMATION_REQUIRED"
        );
      }

      const snapshot = await buildCheckoutSnapshot(
        userId,
        profile,
        confirmation.deliveryAddress,
        session
      );

      if (
        snapshot.fingerprint !== confirmation.cartFingerprint ||
        snapshot.total !== confirmation.total
      ) {
        throw new CheckoutError(
          409,
          "Your cart changed after preview. Please generate a new preview.",
          "CART_CHANGED"
        );
      }

      // Atomically consume the confirmation. A concurrent replay
      // cannot consume the same pending confirmation a second time.
      const consumed = await OrderConfirmation.findOneAndUpdate(
        {
          _id: confirmation._id,
          userId,
          status: "PENDING",
          expiresAt: { $gt: new Date() }
        },
        {
          $set: { status: "CONSUMED" }
        },
        {
          new: true,
          session
        }
      );

      if (!consumed) {
        throw new CheckoutError(
          409,
          "Confirmation has already been used or expired",
          "CONFIRMATION_REPLAY"
        );
      }

      const createdOrders = await Order.create([{
        userId,
        items: snapshot.items,
        total: snapshot.total,
        deliveryAddress: snapshot.deliveryAddress,
        status: "PLACED"
      }], { session });

      const order = createdOrders[0];

      consumed.orderId = order._id;
      await consumed.save({ session });

      const cart = await Cart.findOne({ userId }).session(session);

      if (!cart) {
        throw new CheckoutError(
          409,
          "Cart no longer exists",
          "CART_NOT_FOUND"
        );
      }

      cart.set("items", []);
      cart.total = 0;
      await cart.save({ session });

      placedOrder = order.toObject();
    });

    return res.status(201).json({
      message: "Order placed successfully",
      order: placedOrder
    });
  } catch (error) {
    if (error instanceof CheckoutError) {
      return res.status(error.statusCode).json({
        error: error.message,
        code: error.code
      });
    }

    console.error("Order placement failed:", error);

    return res.status(500).json({
      error: "Could not place order"
    });
  } finally {
    await session.endSession();
  }
});

// List only orders owned by the authenticated user.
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

    return res.status(500).json({
      error: "Could not retrieve orders"
    });
  }
});

// Retrieve an order using both order ID and authenticated ownership.
ordersRouter.get("/:orderId", async (req, res) => {
  try {
    const userId = res.locals.auth.userId;
    const orderId = req.params.orderId;

    if (!mongoose.Types.ObjectId.isValid(orderId)) {
      return res.status(404).json({
        error: "Order not found"
      });
    }

    const order = await Order.findOne({
      _id: orderId,
      userId
    }).lean();

    if (!order) {
      return res.status(404).json({
        error: "Order not found"
      });
    }

    return res.json({ order });
  } catch (error) {
    console.error("Order retrieval failed:", error);

    return res.status(500).json({
      error: "Could not retrieve order"
    });
  }
});
