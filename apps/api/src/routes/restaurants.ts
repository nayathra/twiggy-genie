import { Router } from "express";

function normalizeAllergen(value: string): string {
  return value.trim().toLowerCase().replace(/[\\s_-]+/g, "").replace(/s$/, "");
}
import { z } from "zod";
import { Restaurant } from "../models/Restaurant.js";
import { Dish } from "../models/Dish.js";
import { requireAuth } from "../middleware/auth.js";

export const restaurantsRouter = Router();

restaurantsRouter.use(requireAuth);

const cityCenters: Record<string, { lat: number; lng: number }> = {
  bengaluru: { lat: 12.9716, lng: 77.5946 },
  mumbai: { lat: 19.0760, lng: 72.8777 },
  delhi: { lat: 28.6139, lng: 77.2090 },
  hyderabad: { lat: 17.3850, lng: 78.4867 },
  chennai: { lat: 13.0827, lng: 80.2707 },
  pune: { lat: 18.5204, lng: 73.8567 }
};

function calculateDistance(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const radians = (degrees: number) => degrees * Math.PI / 180;
  const earthRadiusKm = 6371;

  const dLat = radians(lat2 - lat1);
  const dLng = radians(lng2 - lng1);

  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(radians(lat1)) *
    Math.cos(radians(lat2)) *
    Math.sin(dLng / 2) ** 2;

  return earthRadiusKm * 2 *
    Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

const searchSchema = z.object({
  city: z.string().trim().min(1).max(100).optional(),
  cuisine: z.string().trim().min(1).max(100).optional(),
  vegetarian: z.enum(["true", "false"]).optional(),
  maxPrice: z.coerce.number().finite().min(0).optional(),
  minRating: z.coerce.number().min(0).max(5).optional(),
  maxEta: z.coerce.number().int().positive().optional(),
  lat: z.coerce.number().min(-90).max(90).optional(),
  lng: z.coerce.number().min(-180).max(180).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20)
}).superRefine((data, ctx) => {
  if ((data.lat === undefined) !== (data.lng === undefined)) {
    ctx.addIssue({
      code: "custom",
      message: "Both lat and lng must be provided together"
    });
  }
});

restaurantsRouter.get("/", async (req, res) => {
  const parsed = searchSchema.safeParse(req.query);

  if (!parsed.success) {
    return res.status(400).json({
      error: "Invalid search filters",
      details: parsed.error.issues
    });
  }

  try {
    const filters = parsed.data;
    const profile = res.locals.auth.profile;

    const requestedCity = filters.city ?? profile.city;
    const city =
      requestedCity.trim().toLowerCase() === "bangalore"
        ? "Bengaluru"
        : requestedCity;
    const diet = profile.diet;
    const allergens: string[] = (profile.allergens ?? [])
      .map((value: string) => value.trim().toLowerCase());

    const allowedTypes =
      diet === "veg" ? ["veg"] :
      diet === "jain" ? ["veg"] :
      diet === "eggetarian" ? ["veg", "egg"] :
      ["veg", "egg", "nonveg"];

    const dishFilter: Record<string, unknown> = {
      veg_type: filters.vegetarian === "true"
        ? { $in: ["veg"] }
        : { $in: allowedTypes },
      allergens: { $nin: allergens }
    };

    if (diet === "jain") {
      dishFilter.jain_friendly = true;
    }

    if (filters.maxPrice !== undefined) {
      dishFilter.price = { $lte: filters.maxPrice };
    }

    const matchingDishes = await Dish.find(dishFilter)
      .select("restaurant_id prep_minutes price")
      .lean();

    const dishMetrics = new Map<
      string,
      { count: number; minPrep: number; minPrice: number }
    >();

    for (const dish of matchingDishes) {
      const current = dishMetrics.get(dish.restaurant_id);

      if (!current) {
        dishMetrics.set(dish.restaurant_id, {
          count: 1,
          minPrep: dish.prep_minutes,
          minPrice: dish.price
        });
      } else {
        current.count++;
        current.minPrep = Math.min(current.minPrep, dish.prep_minutes);
        current.minPrice = Math.min(current.minPrice, dish.price);
      }
    }

    const restaurantFilter: Record<string, unknown> = {
      city: new RegExp(
        city.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
        "i"
      )
    };

    if (filters.cuisine) {
      restaurantFilter.cuisine = new RegExp(
        filters.cuisine.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
        "i"
      );
    }

    if (filters.minRating !== undefined) {
      restaurantFilter.rating = { $gte: filters.minRating };
    }

    const restaurants = await Restaurant.find(restaurantFilter)
      .sort({ rating: -1 })
      .lean();

    const destination = filters.lat !== undefined
      ? { lat: filters.lat, lng: filters.lng! }
      : cityCenters[city.toLowerCase()];

    if (!destination) {
      return res.status(400).json({
        error: "Provide destination coordinates for ETA calculation"
      });
    }

    const results = restaurants.flatMap(restaurant => {
      const metrics = dishMetrics.get(restaurant.id);

      if (!metrics) return [];

      const distanceKm = calculateDistance(
        destination.lat,
        destination.lng,
        restaurant.lat,
        restaurant.lng
      );

      // Approximation using an average urban travel speed of 25 km/h.
      const travelMinutes = Math.ceil(distanceKm / 25 * 60);
      const etaMinutes = metrics.minPrep + travelMinutes;

      if (
        filters.maxEta !== undefined &&
        etaMinutes > filters.maxEta
      ) {
        return [];
      }

      return [{
        ...restaurant,
        matchingDishCount: metrics.count,
        minimumDishPrice: metrics.minPrice,
        distanceKm: Number(distanceKm.toFixed(2)),
        travelMinutes,
        etaMinutes,
        canOrder: restaurant.is_open
      }];
    });

    return res.json({
      count: Math.min(results.length, filters.limit),
      etaMethod: filters.lat !== undefined
        ? "provided coordinates"
        : "approximate city-centre coordinates",
      restaurants: results.slice(0, filters.limit)
    });
  } catch (error) {
    console.error("Restaurant search failed:", error);

    return res.status(500).json({
      error: "Restaurant search failed"
    });
  }
});

restaurantsRouter.get("/:restaurantId/menu", async (req, res) => {
  try {
    const restaurant = await Restaurant.findOne({
      id: req.params.restaurantId
    }).lean();

    if (!restaurant) {
      return res.status(404).json({
        error: "Restaurant not found"
      });
    }

    const profile = res.locals.auth.profile;
    const allergens: string[] = (profile.allergens ?? [])
      .map((value: string) => normalizeAllergen(value));

    const dishes = await Dish.find({
      restaurant_id: restaurant.id
    }).sort({ rating: -1 }).lean();

    const menu = dishes.map(dish => {
      const dietAllowed =
        profile.diet === "veg"
          ? dish.veg_type === "veg"
          : profile.diet === "jain"
            ? dish.veg_type === "veg" && dish.jain_friendly
            : profile.diet === "eggetarian"
              ? ["veg", "egg"].includes(dish.veg_type)
              : true;

      const conflictingAllergens = dish.allergens.filter(
        allergen => allergens.includes(normalizeAllergen(allergen))
      );

      return {
        ...dish,
        eligible: dietAllowed && conflictingAllergens.length === 0,
        ineligibleReasons: [
          ...(!dietAllowed ? ["Dietary restriction"] : []),
          ...(conflictingAllergens.length
            ? ["Contains a restricted allergen"]
            : [])
        ]
      };
    });

    return res.json({
      restaurant: {
        ...restaurant,
        canOrder: restaurant.is_open
      },
      totalDishes: menu.length,
      eligibleDishes: menu.filter(dish => dish.eligible).length,
      dishes: menu
    });
  } catch (error) {
    console.error("Menu retrieval failed:", error);

    return res.status(500).json({
      error: "Could not retrieve restaurant menu"
    });
  }
});
