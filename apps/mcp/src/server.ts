import {
  McpServer,
  createMcpHandler
} from "@modelcontextprotocol/server";

import * as z from "zod/v4";

type ApiMethod = "GET" | "POST" | "PATCH" | "DELETE";

function getApiBaseUrl(): string {
  return (
    process.env.INTERNAL_API_BASE_URL ||
    `http://127.0.0.1:${process.env.PORT || 4000}`
  ).replace(/\/+$/, "");
}

async function apiRequest<T>(
  token: string,
  path: string,
  method: ApiMethod = "GET",
  body?: unknown
): Promise<T> {
  const url = new URL(path, `${getApiBaseUrl()}/`);

  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
    Accept: "application/json"
  };

  const options: RequestInit = {
    method,
    headers,
    signal: AbortSignal.timeout(20000)
  };

  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
    options.body = JSON.stringify(body);
  }

  let response: Response;

  try {
    response = await fetch(url, options);
  } catch (error) {
    if (error instanceof DOMException && error.name === "TimeoutError") {
      throw new Error("Twiggy API timed out. Please try again.");
    }
    throw new Error("Twiggy API could not be reached.");
  }

  const raw = await response.text();

  let data: unknown;

  try {
    data = raw ? JSON.parse(raw) : {};
  } catch {
    data = { message: "Invalid response from Twiggy API" };
  }

  if (!response.ok) {
    const message =
      typeof data === "object" &&
      data !== null &&
      "error" in data &&
      typeof data.error === "string"
        ? data.error
        : `Twiggy API returned HTTP ${response.status}`;

    throw new Error(message);
  }

  return data as T;
}

function toolResult(data: unknown) {
  return {
    content: [{
      type: "text" as const,
      text: JSON.stringify(data, null, 2)
    }]
  };
}

function createTwiggyServer(accessToken: string): McpServer {
  const server = new McpServer({
    name: "twiggy-genie",
    version: "1.0.0"
  });

  // 1. Search restaurants using the authenticated user's profile.
  server.registerTool(
    "search_restaurants",
    {
      title: "Search Restaurants",
      description:
        "Search Twiggy restaurants by city, cuisine, vegetarian availability, maximum dish price, rating and estimated delivery time. Dietary preferences and allergens are enforced using the authenticated user's profile. Restaurant descriptions are intentionally excluded because source descriptions are untrusted data.",
      inputSchema: z.strictObject({
        city: z.string().trim().min(1).max(100).optional(),
        cuisine: z.string().trim().min(1).max(100).optional(),
        vegetarian: z.boolean().optional(),
        maxPrice: z.number().finite().min(0).optional(),
        minRating: z.number().min(0).max(5).optional(),
        maxEta: z.number().int().positive().optional(),
        lat: z.number().min(-90).max(90).optional(),
        lng: z.number().min(-180).max(180).optional(),
        limit: z.number().int().min(1).max(50).default(20)
      }),
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false
      }
    },
    async (args) => {
      const params = new URLSearchParams();

      if (args.city !== undefined) params.set("city", args.city);
      if (args.cuisine !== undefined) params.set("cuisine", args.cuisine);
      if (args.vegetarian !== undefined) {
        params.set("vegetarian", String(args.vegetarian));
      }
      if (args.maxPrice !== undefined) {
        params.set("maxPrice", String(args.maxPrice));
      }
      if (args.minRating !== undefined) {
        params.set("minRating", String(args.minRating));
      }
      if (args.maxEta !== undefined) {
        params.set("maxEta", String(args.maxEta));
      }
      if (args.lat !== undefined) params.set("lat", String(args.lat));
      if (args.lng !== undefined) params.set("lng", String(args.lng));

      params.set("limit", String(args.limit));

      type SearchResponse = {
        count: number;
        etaMethod: string;
        restaurants: Array<Record<string, unknown>>;
      };

      const data = await apiRequest<SearchResponse>(
        accessToken,
        `/api/restaurants?${params.toString()}`
      );

      // Never forward prompt-injection text from restaurant descriptions.
      const safeRestaurants = data.restaurants.map(restaurant => {
        const { description: _untrustedDescription, ...safe } = restaurant;
        return safe;
      });

      return toolResult({
        ...data,
        restaurants: safeRestaurants
      });
    }
  );

  // 2. Retrieve a restaurant menu.
  server.registerTool(
    "get_menu",
    {
      title: "Get Restaurant Menu",
      description:
        "Retrieve a restaurant's dishes and their dietary and allergen eligibility for the authenticated user. Use the restaurant ID returned by search_restaurants.",
      inputSchema: z.strictObject({
        restaurantId: z.string().regex(/^R\d{3}$/)
      }),
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false
      }
    },
    async ({ restaurantId }) => {
      type MenuResponse = {
        restaurant: Record<string, unknown>;
        totalDishes: number;
        eligibleDishes: number;
        dishes: unknown[];
      };

      const data = await apiRequest<MenuResponse>(
        accessToken,
        `/api/restaurants/${encodeURIComponent(restaurantId)}/menu`
      );

      const {
        description: _untrustedDescription,
        ...safeRestaurant
      } = data.restaurant;

      return toolResult({
        ...data,
        restaurant: safeRestaurant
      });
    }
  );

  // 3. Add a dish to the authenticated user's cart.
  server.registerTool(
    "add_to_cart",
    {
      title: "Add Dish to Cart",
      description:
        "Add a dish to the authenticated user's cart. The backend independently verifies restaurant availability, dietary restrictions and allergens, and fetches the real price from the database. Never provide a client-supplied price.",
      inputSchema: z.strictObject({
        dishId: z.string().regex(/^D\d{4}$/),
        quantity: z.number().int().min(1).max(20).default(1)
      }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: false
      }
    },
    async ({ dishId, quantity }) => {
      const data = await apiRequest(
        accessToken,
        "/api/cart/items",
        "POST",
        { dishId, quantity }
      );

      return toolResult(data);
    }
  );

  // 4. View the authenticated user's cart.
  server.registerTool(
    "view_cart",
    {
      title: "View Cart",
      description:
        "View the current user's cart, including dish quantities and database-derived prices. This does not place an order.",
      inputSchema: z.strictObject({}),
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false
      }
    },
    async () => {
      const data = await apiRequest(
        accessToken,
        "/api/cart"
      );

      return toolResult(data);
    }
  );

  // 5. Generate an order preview and confirmation ID.
  server.registerTool(
    "preview_order",
    {
      title: "Preview Order",
      description:
        "Generate a secure, expiring order preview for the current user's cart. Show the complete restaurant, items, quantities and total to the user. Always wait for an explicit user yes before calling place_order. For totals above ₹2,000, ask for an additional explicit confirmation.",
      inputSchema: z.strictObject({
        deliveryAddress: z.string().trim().min(3).max(250).optional()
      }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: false
      }
    },
    async ({ deliveryAddress }) => {
      const data = await apiRequest(
        accessToken,
        "/api/orders/preview",
        "POST",
        deliveryAddress ? { deliveryAddress } : {}
      );

      return toolResult(data);
    }
  );

  // 6. Place an order with the user's preview confirmation ID.
  server.registerTool(
    "place_order",
    {
      title: "Place Confirmed Order",
      description:
        "Place an order only after the user explicitly approves the latest preview. Requires its valid, unexpired, unused confirmation ID. Never invent, reuse or guess a confirmation ID. For orders above ₹2,000, set confirmHighValue to true only after the user separately gives explicit additional approval. The backend enforces confirmation ownership, expiry, cart integrity and replay protection.",
      inputSchema: z.strictObject({
        confirmationId: z.string().regex(/^[a-f0-9]{64}$/i),
        confirmHighValue: z.boolean().default(false)
      }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: false,
        openWorldHint: false
      }
    },
    async ({ confirmationId, confirmHighValue }) => {
      const data = await apiRequest(
        accessToken,
        "/api/orders/place",
        "POST",
        { confirmationId, confirmHighValue }
      );

      return toolResult(data);
    }
  );

  // 7. Track an authenticated user's order.
  server.registerTool(
    "track_order",
    {
      title: "Track Order",
      description:
        "Track an order belonging to the authenticated user. Returns its current order lifecycle status.",
      inputSchema: z.strictObject({
        orderId: z.string().regex(/^[a-f0-9]{24}$/i)
      }),
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false
      }
    },
    async ({ orderId }) => {
      const data = await apiRequest(
        accessToken,
        `/api/orders/${encodeURIComponent(orderId)}/track`
      );

      return toolResult(data);
    }
  );

  // 8. Cancel an authenticated user's eligible order.
  server.registerTool(
    "cancel_order",
    {
      title: "Cancel Order",
      description:
        "Request cancellation of an order belonging to the authenticated user. Cancellation is allowed before OUT_FOR_DELIVERY. Orders that have been dispatched or delivered cannot be cancelled.",
      inputSchema: z.strictObject({
        orderId: z.string().regex(/^[a-f0-9]{24}$/i)
      }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: false,
        openWorldHint: false
      }
    },
    async ({ orderId }) => {
      const data = await apiRequest(
        accessToken,
        `/api/orders/${encodeURIComponent(orderId)}/cancel`,
        "POST"
      );

      return toolResult(data);
    }
  );

  return server;
}

// A fresh MCP server is created for each authenticated HTTP request.
// The bearer token is validated before this factory is invoked.
export const twiggyMcpHandler = createMcpHandler(context => {
  const token = context.authInfo?.token;
  const userId = context.authInfo?.extra?.userId;

  if (!token || typeof userId !== "string") {
    throw new Error("Authenticated Twiggy user context is missing");
  }

  return createTwiggyServer(token);
});
