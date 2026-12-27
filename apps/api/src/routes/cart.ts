import { Router } from "express";
import { z } from "zod";

import { Cart } from "../models/Cart.js";
import { Dish } from "../models/Dish.js";
import { Restaurant } from "../models/Restaurant.js";
import { requireAuth } from "../middleware/auth.js";

export const cartRouter = Router();

cartRouter.use(requireAuth);

interface UserProfile {
  diet: "veg" | "jain" | "eggetarian" | "nonveg";
  allergens?: string[];
}

const addItemSchema = z.object({
  dishId: z.string().regex(/^D\d{4}$/, "Invalid dish ID"),
  quantity: z.number().int().min(1).max(20).default(1)
});

const updateQuantitySchema = z.object({
  quantity: z.number().int().min(1).max(20)
});

function isDuplicateKey(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === 11000
  );
}

// Create one cart per authenticated user.
async function getOrCreateCart(userId: string) {
  let cart = await Cart.findOne({ userId });

  if (cart) return cart;

  try {
    return await Cart.create({
      userId,
      items: [],
      total: 0
    });
  } catch (error) {
    // Handle concurrent first-time cart creation.
    if (isDuplicateKey(error)) {
      cart = await Cart.findOne({ userId });
      if (cart) return cart;
    }

    throw error;
  }
}

function normalizeAllergen(value: string): string {
  return value.trim().toLowerCase().replace(/[\\s_-]+/g, "").replace(/s$/, "");
}

// Recheck dietary and allergen restrictions on every cart mutation.
function validateDishForProfile(
  dish: {
    veg_type: string;
    jain_friendly: boolean;
    allergens: string[];
  },
  profile: UserProfile
): string | null {
  const dietAllowed =
    profile.diet === "veg"
      ? dish.veg_type === "veg"
      : profile.diet === "jain"
        ? dish.veg_type === "veg" && dish.jain_friendly
        : profile.diet === "eggetarian"
          ? ["veg", "egg"].includes(dish.veg_type)
          : ["veg", "egg", "nonveg"].includes(dish.veg_type);

  if (!dietAllowed) {
    return "This dish does not meet the user's dietary restrictions";
  }

  const restrictedAllergens = new Set(
    (profile.allergens ?? []).map(normalizeAllergen)
  );

  const conflicts = dish.allergens.filter(item =>
    restrictedAllergens.has(normalizeAllergen(item))
  );

  if (conflicts.length > 0) {
    return "This dish contains an allergen restricted by the user";
  }

  return null;
}

function recalculateTotal(cart: {
  items: Array<{ unitPrice: number; quantity: number }>;
}): number {
  return cart.items.reduce(
    (sum, item) => sum + item.unitPrice * item.quantity,
    0
  );
}

// View the authenticated user's cart.
cartRouter.get("/", async (_req, res) => {
  try {
    const userId = res.locals.auth.userId;
    const cart = await Cart.findOne({ userId }).lean();

    return res.json({
      cart,
      message: cart ? "Cart retrieved successfully" : "Cart is empty"
    });
  } catch (error) {
    console.error("Cart retrieval failed:", error);

    return res.status(500).json({
      error: "Could not retrieve cart"
    });
  }
});

// Add a dish. Price and restaurant are always loaded from MongoDB.
cartRouter.post("/items", async (req, res) => {
  const parsed = addItemSchema.safeParse(req.body);

  if (!parsed.success) {
    return res.status(400).json({
      error: "Invalid cart item",
      details: parsed.error.issues
    });
  }

  try {
    const userId = res.locals.auth.userId;
    const profile = res.locals.auth.profile as UserProfile;
    const { dishId, quantity } = parsed.data;

    const dish = await Dish.findOne({ id: dishId }).lean();

    if (!dish) {
      return res.status(404).json({
        error: "Dish not found"
      });
    }

    const restaurant = await Restaurant.findOne({
      id: dish.restaurant_id
    }).lean();

    if (!restaurant) {
      return res.status(404).json({
        error: "Restaurant not found"
      });
    }

    if (!restaurant.is_open) {
      return res.status(409).json({
        error: "Restaurant is currently closed and cannot accept orders"
      });
    }

    const eligibilityError = validateDishForProfile(dish, profile);

    if (eligibilityError) {
      return res.status(409).json({
        error: eligibilityError
      });
    }

    const cart = await getOrCreateCart(userId);

    // Enforce one restaurant per cart.
    const existingRestaurantId = cart.items.find(
      item => item.restaurantId !== dish.restaurant_id
    )?.restaurantId;

    if (existingRestaurantId) {
      return res.status(409).json({
        error: "Your cart contains items from another restaurant.",
        message: `Please clear your cart before adding dishes from ${restaurant.name}.`,
        currentRestaurantId: existingRestaurantId,
        requestedRestaurantId: dish.restaurant_id
      });
    }

    const existingIndex = cart.items.findIndex(
      item => item.dishId === dish.id
    );


    if (existingIndex >= 0) {
      const newQuantity =
        cart.items[existingIndex].quantity + quantity;

      if (newQuantity > 20) {
        return res.status(400).json({
          error: "Maximum quantity per dish is 20"
        });
      }

      cart.items[existingIndex].quantity = newQuantity;
      cart.items[existingIndex].unitPrice = dish.price;
    } else {
      cart.items.push({
        dishId: dish.id,
        restaurantId: dish.restaurant_id,
        name: dish.name,
        quantity,
        unitPrice: dish.price
      });
    }

    cart.total = recalculateTotal(cart);
    await cart.save();

    return res.status(200).json({
      message: "Dish added to cart",
      cart
    });
  } catch (error) {
    console.error("Add to cart failed:", error);

    return res.status(500).json({
      error: "Could not add dish to cart"
    });
  }
});

// Update quantity. Revalidate the dish and refresh its database price.
cartRouter.patch("/items/:dishId", async (req, res) => {
  const params = z.object({
    dishId: z.string().regex(/^D\d{4}$/)
  }).safeParse(req.params);

  const body = updateQuantitySchema.safeParse(req.body);

  if (!params.success || !body.success) {
    return res.status(400).json({
      error: "Invalid dish ID or quantity"
    });
  }

  try {
    const userId = res.locals.auth.userId;
    const profile = res.locals.auth.profile as UserProfile;

    const cart = await Cart.findOne({ userId });

    if (!cart) {
      return res.status(404).json({
        error: "Cart not found"
      });
    }

    const item = cart.items.find(
      entry => entry.dishId === params.data.dishId
    );

    if (!item) {
      return res.status(404).json({
        error: "Dish is not in your cart"
      });
    }

    const dish = await Dish.findOne({
      id: params.data.dishId
    }).lean();

    if (!dish) {
      return res.status(404).json({
        error: "Dish no longer exists"
      });
    }

    const restaurant = await Restaurant.findOne({
      id: dish.restaurant_id
    }).lean();

    if (!restaurant || !restaurant.is_open) {
      return res.status(409).json({
        error: "Restaurant is unavailable"
      });
    }

    const eligibilityError = validateDishForProfile(dish, profile);

    if (eligibilityError) {
      return res.status(409).json({
        error: eligibilityError
      });
    }

    item.quantity = body.data.quantity;
    item.unitPrice = dish.price;
    item.name = dish.name;

    cart.total = recalculateTotal(cart);
    await cart.save();

    return res.json({
      message: "Cart quantity updated",
      cart
    });
  } catch (error) {
    console.error("Cart update failed:", error);

    return res.status(500).json({
      error: "Could not update cart"
    });
  }
});

// Remove one dish from the authenticated user's cart.
cartRouter.delete("/items/:dishId", async (req, res) => {
  const parsed = z.object({
    dishId: z.string().regex(/^D\d{4}$/)
  }).safeParse(req.params);

  if (!parsed.success) {
    return res.status(400).json({
      error: "Invalid dish ID"
    });
  }

  try {
    const userId = res.locals.auth.userId;

    const cart = await Cart.findOne({ userId });

    if (!cart) {
      return res.status(404).json({
        error: "Cart not found"
      });
    }

    const index = cart.items.findIndex(
      item => item.dishId === parsed.data.dishId
    );

    if (index === -1) {
      return res.status(404).json({
        error: "Dish is not in your cart"
      });
    }

    cart.items.splice(index, 1);
    cart.total = recalculateTotal(cart);

    await cart.save();

    return res.json({
      message: "Dish removed from cart",
      cart
    });
  } catch (error) {
    console.error("Remove cart item failed:", error);

    return res.status(500).json({
      error: "Could not remove dish"
    });
  }
});

// Clear the authenticated user's entire cart.
cartRouter.delete("/", async (_req, res) => {
  try {
    const userId = res.locals.auth.userId;

    const cart = await Cart.findOneAndUpdate(
      { userId },
      { $set: { items: [], total: 0 } },
      { new: true }
    ).lean();

    return res.json({
      message: "Cart cleared",
      cart
    });
  } catch (error) {
    console.error("Cart clearing failed:", error);

    return res.status(500).json({
      error: "Could not clear cart"
    });
  }
});
