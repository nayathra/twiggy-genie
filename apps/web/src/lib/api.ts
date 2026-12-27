
export interface UserProfile {
  address: string;
  diet: "veg" | "jain" | "eggetarian" | "nonveg";
  allergens: string[];
  city: string;
  budget: number;
}

export interface User {
  id: string;
  email: string;
  profile: UserProfile;
}

export interface AuthResponse {
  token: string;
  user: User;
}

export interface Restaurant {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  rating: number;
  is_open: boolean;
  etaMinutes: number;
  matchingDishCount: number;
  minimumDishPrice: number;
}

export interface Dish {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: "veg" | "egg" | "nonveg";
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  rating: number;
  eligible: boolean;
  ineligibleReasons: string[];
}

export interface CartItem {
  dishId: string;
  restaurantId: string;
  name: string;
  quantity: number;
  unitPrice: number;
}

export interface Cart {
  _id: string;
  userId: string;
  items: CartItem[];
  total: number;
}

export interface MenuResponse {
  restaurant: {
    id: string;
    name: string;
    cuisine: string;
    is_open: boolean;
  };
  totalDishes: number;
  eligibleDishes: number;
  dishes: Dish[];
}

export interface ChatToolEvent {
  name: string;
  arguments: Record<string, unknown>;
  status: "success" | "error";
  summary: string;
}

export interface PendingOrder {
  confirmationId: string;
  preview: Record<string, unknown>;
}

export interface ChatResponse {
  sessionId: string;
  message: string;
  toolEvents: ChatToolEvent[];
  pendingOrder: PendingOrder | null;
}

const API_BASE = import.meta.env.VITE_API_BASE_URL || "";

async function request<T>(
  path: string,
  token?: string,
  options: RequestInit = {}
): Promise<T> {
  const headers = new Headers(options.headers);

  headers.set("Accept", "application/json");

  if (options.body) {
    headers.set("Content-Type", "application/json");
  }

  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers
  });

  const data: unknown = await response.json().catch(() => ({}));

  if (!response.ok) {
    const message =
      typeof data === "object" &&
      data !== null &&
      "error" in data &&
      typeof data.error === "string"
        ? data.error
        : `Request failed with HTTP ${response.status}`;

    throw new Error(message);
  }

  return data as T;
}

async function streamChat(
  token: string,
  message: string,
  sessionId = "main",
  onDelta: (text: string) => void = () => {},
  onToolStart: (
    event: { name: string; arguments: Record<string, unknown> }
  ) => void = () => {},
  onToolResult: (event: ChatToolEvent) => void = () => {}
): Promise<ChatResponse> {
  const response = await fetch(`${API_BASE}/api/chat/stream`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      Accept: "text/event-stream"
    },
    body: JSON.stringify({ message, sessionId })
  });

  if (!response.ok) {
    const data: unknown = await response.json().catch(() => ({}));

    const errorMessage =
      typeof data === "object" &&
      data !== null &&
      "error" in data &&
      typeof data.error === "string"
        ? data.error
        : `Chat request failed: HTTP ${response.status}`;

    throw new Error(errorMessage);
  }

  if (!response.body) {
    throw new Error("Streaming response body is unavailable.");
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();

  let buffer = "";
  let completed: ChatResponse | null = null;

  try {
    while (true) {
      const { value, done } = await reader.read();

      if (done) break;

      buffer += decoder.decode(value, { stream: true });

      const blocks = buffer.split(/\r?\n\r?\n/);
      buffer = blocks.pop() ?? "";

      for (const block of blocks) {
        let eventName = "message";
        const dataLines: string[] = [];

        for (const line of block.split(/\r?\n/)) {
          if (line.startsWith("event:")) {
            eventName = line.slice(6).trim();
          } else if (line.startsWith("data:")) {
            dataLines.push(line.slice(5).trimStart());
          }
        }

        if (!dataLines.length) continue;

        const payload: unknown = JSON.parse(dataLines.join("\n"));

        if (
          eventName === "delta" &&
          typeof payload === "object" &&
          payload !== null &&
          "text" in payload &&
          typeof payload.text === "string"
        ) {
          onDelta(payload.text);
        }

        if (
          eventName === "tool_start" &&
          typeof payload === "object" &&
          payload !== null &&
          "name" in payload &&
          typeof payload.name === "string"
        ) {
          onToolStart({
            name: payload.name,
            arguments:
              "arguments" in payload &&
              typeof payload.arguments === "object" &&
              payload.arguments !== null
                ? payload.arguments as Record<string, unknown>
                : {}
          });
        }

        if (eventName === "tool_result") {
          onToolResult(payload as ChatToolEvent);
        }

        if (eventName === "complete") {
          completed = payload as ChatResponse;
        }

        if (eventName === "error") {
          const errorMessage =
            typeof payload === "object" &&
            payload !== null &&
            "error" in payload &&
            typeof payload.error === "string"
              ? payload.error
              : "The chat stream failed.";

          throw new Error(errorMessage);
        }
      }
    }
  } finally {
    reader.releaseLock();
  }

  if (!completed) {
    throw new Error("Chat stream ended without a completion event.");
  }

  return completed;
}

export const api = {
  health: () =>
    request<{ status: string; database: string }>("/health"),

  register: (body: {
    email: string;
    password: string;
    profile: UserProfile;
  }) =>
    request<AuthResponse>("/api/auth/register", undefined, {
      method: "POST",
      body: JSON.stringify(body)
    }),

  login: (email: string, password: string) =>
    request<AuthResponse>("/api/auth/login", undefined, {
      method: "POST",
      body: JSON.stringify({ email, password })
    }),

  me: (token: string) =>
    request<{
      userId: string;
      profile: UserProfile;
    }>("/api/me", token),

  restaurants: (token: string, city: string) => {
    const params = new URLSearchParams({
      city,
      limit: "12"
    });

    return request<{
      count: number;
      restaurants: Restaurant[];
    }>(`/api/restaurants?${params}`, token);
  },

  menu: (token: string, restaurantId: string) =>
    request<MenuResponse>(
      `/api/restaurants/${encodeURIComponent(restaurantId)}/menu`,
      token
    ),

  cart: (token: string) =>
    request<{ cart: Cart | null }>("/api/cart", token),

  addToCart: (token: string, dishId: string, quantity: number) =>
    request<{ message: string; cart: Cart }>(
      "/api/cart/items",
      token,
      {
        method: "POST",
        body: JSON.stringify({ dishId, quantity })
      }
    ),

  updateCartItem: (token: string, dishId: string, quantity: number) =>
    request<{ cart: Cart }>(
      `/api/cart/items/${encodeURIComponent(dishId)}`,
      token,
      {
        method: "PATCH",
        body: JSON.stringify({ quantity })
      }
    ),

  removeCartItem: (token: string, dishId: string) =>
    request<{ cart: Cart }>(
      `/api/cart/items/${encodeURIComponent(dishId)}`,
      token,
      { method: "DELETE" }
    ),

  chatStream: streamChat,

  chat: (token: string, message: string, sessionId = "main") =>
    request<ChatResponse>("/api/chat", token, {
      method: "POST",
      body: JSON.stringify({ message, sessionId })
    }),

  confirmOrder: (
    token: string,
    confirmationId: string,
    confirmHighValue = false
  ) =>
    request<{ success: boolean; order: unknown }>(
      "/api/chat/confirm",
      token,
      {
        method: "POST",
        body: JSON.stringify({
          approved: true,
          confirmationId,
          confirmHighValue
        })
      }
    )
};
