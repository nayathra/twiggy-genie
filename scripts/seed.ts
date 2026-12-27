import "dotenv/config";
import mongoose from "mongoose";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

import { Restaurant } from "../apps/api/src/models/Restaurant.js";
import { Dish } from "../apps/api/src/models/Dish.js";

interface RestaurantSeed {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  lat: number;
  lng: number;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
}

interface DishSeed {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: string;
  jain_friendly: boolean;
  spice_level: number;
  allergens: unknown;
  price: number;
  prep_minutes: number;
  rating: number;
}

async function readDataset<T>(file: string): Promise<T[]> {
  const filePath = resolve(
    process.cwd(),
    "data/raw/twiggy_genie_v1",
    file
  );

  const content = await readFile(filePath, "utf8");
  const parsed: unknown = JSON.parse(content);

  if (!Array.isArray(parsed)) {
    throw new Error(`${file} must contain a JSON array`);
  }

  return parsed as T[];
}

async function seed(): Promise<void> {
  const uri = process.env.MONGODB_URI;
  const databaseName = process.env.MONGODB_DATABASE?.trim();

  if (!uri) {
    throw new Error("MONGODB_URI is missing");
  }

  if (!databaseName) {
    throw new Error(
      "MONGODB_DATABASE is missing. Set it explicitly to avoid seeding the wrong database."
    );
  }

  const [restaurants, dishes] = await Promise.all([
    readDataset<RestaurantSeed>("restaurants.json"),
    readDataset<DishSeed>("dishes.json")
  ]);

  if (restaurants.length !== 120 || dishes.length !== 3000) {
    throw new Error(
      `Unexpected dataset size: ${restaurants.length} restaurants, ${dishes.length} dishes`
    );
  }

  const restaurantIds = new Set(restaurants.map(r => r.id));
  const dishIds = new Set(dishes.map(d => d.id));

  if (
    restaurantIds.size !== restaurants.length ||
    dishIds.size !== dishes.length
  ) {
    throw new Error("Duplicate restaurant or dish IDs detected");
  }

  const invalidReferences = dishes.filter(
    dish => !restaurantIds.has(dish.restaurant_id)
  );

  if (invalidReferences.length > 0) {
    throw new Error("Some dishes reference missing restaurants");
  }

  await mongoose.connect(uri, {
    dbName: databaseName,
    serverSelectionTimeoutMS: 10000
  });

  try {
    // Replace existing seeded data on each run.
    await Restaurant.deleteMany({});
    await Dish.deleteMany({});

    await Restaurant.insertMany(restaurants, {
      ordered: true
    });

    const normalizedDishes = dishes.map(dish => ({
      ...dish,
      allergens: Array.isArray(dish.allergens)
        ? dish.allergens.map(value => String(value))
        : []
    }));

    await Dish.insertMany(normalizedDishes, {
      ordered: true
    });

    console.log("\n=== TWIGGY DATASET IMPORT SUCCESS ===");
    console.log(`Restaurants imported: ${restaurants.length}`);
    console.log(`Dishes imported: ${dishes.length}`);
    console.log("Original dataset IDs preserved.");
    console.log(`Database: ${databaseName}`);
  } finally {
    await mongoose.disconnect();
  }
}

seed().catch(error => {
  console.error("Dataset import failed:", error);
  process.exitCode = 1;
});
