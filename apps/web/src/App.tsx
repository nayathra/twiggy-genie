import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import ReactMarkdown from "react-markdown";

import {
  api,
  type UserProfile,
  type Restaurant,
  type Dish,
  type Cart,
  type ChatToolEvent,
  type PendingOrder
} from "./lib/api";

import {
  Sparkles,
  ShoppingBag,
  Utensils,
  Search,
  MapPin,
  Star,
  Plus,
  Minus,
  Trash2,
  LogOut,
  Clock,
  ShieldCheck,
  ArrowRight,
  Leaf,
  MessageCircle,
  LoaderCircle,
  Mic,
  Volume2,
  VolumeX
} from "lucide-react";

type AuthResult = {
  token: string;
  email: string;
  profile: UserProfile;
};

type SpeechRecognitionLike = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};

type SpeechWindow = Window & {
  SpeechRecognition?: new () => SpeechRecognitionLike;
  webkitSpeechRecognition?: new () => SpeechRecognitionLike;
};

type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  toolEvents?: ChatToolEvent[];
  activeTool?: string;
};

function money(value: number): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0
  }).format(value);
}

function AuthScreen({
  onAuthenticated
}: {
  onAuthenticated: (result: AuthResult) => void;
}) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [city, setCity] = useState("Bengaluru");
  const [address, setAddress] = useState("");
  const [diet, setDiet] = useState<UserProfile["diet"]>("veg");
  const [allergens, setAllergens] = useState("peanut");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setLoading(true);

    try {
      if (mode === "register") {
        const profile: UserProfile = {
          address,
          diet,
          allergens: allergens
            .split(",")
            .map(item => item.trim().toLowerCase())
            .filter(Boolean),
          city,
          budget: 500
        };

        const result = await api.register({
          email,
          password,
          profile
        });

        onAuthenticated({
          token: result.token,
          email: result.user.email,
          profile: result.user.profile
        });
      } else {
        const result = await api.login(email, password);

        onAuthenticated({
          token: result.token,
          email: result.user.email,
          profile: result.user.profile
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="auth-page">
      <section className="auth-art">
        <div className="brand brand-light">
          <span className="brand-mark"><Sparkles size={21}/></span>
          <span>Twiggy<span className="brand-accent">Genie</span></span>
        </div>

        <div className="auth-art-content">
          <span className="eyebrow">FOOD, YOUR WAY</span>
          <h1>Your cravings.<br/>Your rules.<br/><span>One Genie.</span></h1>
          <p>
            Discover meals, respect your preferences and order through
            a smarter food assistant.
          </p>

          <div className="trust-row">
            <span><ShieldCheck size={17}/> Dietary-aware ordering</span>
            <span><Leaf size={17}/> Preference-aware discovery</span>
          </div>
        </div>

        <div className="auth-art-footer">
          Powered by Twiggy Commerce + Model Context Protocol
        </div>
      </section>

      <section className="auth-form-area">
        <div className="auth-form-card">
          <div className="mobile-brand brand">
            <span className="brand-mark"><Sparkles size={20}/></span>
            <span>Twiggy<span className="brand-accent">Genie</span></span>
          </div>

          <span className="eyebrow">WELCOME TO GENIE</span>
          <h2>{mode === "login" ? "Welcome back." : "Create your account."}</h2>
          <p className="muted">
            {mode === "login"
              ? "Sign in to continue your food journey."
              : "Tell us your preferences to get started."}
          </p>

          <div className="auth-tabs">
            <button
              className={mode === "login" ? "active" : ""}
              onClick={() => { setMode("login"); setError(""); }}
              type="button"
            >
              Sign in
            </button>
            <button
              className={mode === "register" ? "active" : ""}
              onClick={() => { setMode("register"); setError(""); }}
              type="button"
            >
              Create account
            </button>
          </div>

          <form onSubmit={submit} className="auth-fields">
            <label>Email address</label>
            <input
              type="email"
              value={email}
              onChange={event => setEmail(event.target.value)}
              placeholder="you@example.com"
              autoComplete="email"
              required
            />

            <label>Password</label>
            <input
              type="password"
              value={password}
              onChange={event => setPassword(event.target.value)}
              placeholder="At least 8 characters"
              autoComplete={mode === "login" ? "current-password" : "new-password"}
              required
              minLength={8}
              maxLength={72}
            />

            {mode === "register" && (
              <>
                <label>City</label>
                <input
                  value={city}
                  onChange={event => setCity(event.target.value)}
                  placeholder="Your city"
                  required
                />

                <label>Delivery address</label>
                <input
                  value={address}
                  onChange={event => setAddress(event.target.value)}
                  placeholder="Your delivery address"
                />

                <label>Diet preference</label>
                <select value={diet} onChange={event =>
                  setDiet(event.target.value as UserProfile["diet"])
                }>
                  <option value="veg">Vegetarian</option>
                  <option value="jain">Jain</option>
                  <option value="eggetarian">Eggetarian</option>
                  <option value="nonveg">Non-vegetarian</option>
                </select>

                <label>Allergens (comma-separated)</label>
                <input
                  value={allergens}
                  onChange={event => setAllergens(event.target.value)}
                  placeholder="peanut, gluten"
                />
              </>
            )}

            {error && <div className="error-message">{error}</div>}

            <button className="primary-button auth-submit" disabled={loading}>
              {loading
                ? <LoaderCircle className="spin" size={18}/>
                : mode === "login" ? "Sign in" : "Create account"}
              {!loading && <ArrowRight size={18}/>}
            </button>
          </form>

          <p className="auth-note">
            <ShieldCheck size={15}/> Your profile and food restrictions are
            protected by server-side authentication.
          </p>
        </div>
      </section>
    </main>
  );
}

function App() {
  const [token, setToken] = useState(
    () => sessionStorage.getItem("twiggy_token") ?? ""
  );

  const [email, setEmail] = useState("");
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [restaurants, setRestaurants] = useState<Restaurant[]>([]);
  const [selectedRestaurant, setSelectedRestaurant] =
    useState<Restaurant | null>(null);
  const [menu, setMenu] = useState<Dish[]>([]);
  const [cart, setCart] = useState<Cart | null>(null);

  const [health, setHealth] = useState("Checking");
  const [loading, setLoading] = useState(false);
  const [menuLoading, setMenuLoading] = useState(false);
  const menuSectionRef = useRef<HTMLElement | null>(null);
  const [search, setSearch] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [agentInfoVisible, setAgentInfoVisible] = useState(true);
  const [activeView, setActiveView] =
    useState<"discover" | "chat">("discover");

  const [chatInput, setChatInput] = useState("");
  const [chatBusy, setChatBusy] = useState(false);
  const [voiceListening, setVoiceListening] = useState(false);
  const [voiceNotice, setVoiceNotice] = useState("");
  const [speakingMessageId, setSpeakingMessageId] = useState<string | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([
    {
      id: "welcome",
      role: "assistant",
      content:
        "Hi! I'm Twiggy Genie. Tell me what you're craving, and I'll help you discover restaurants, explore menus and build your cart."
    }
  ]);

  const [pendingOrder, setPendingOrder] =
    useState<PendingOrder | null>(null);

  const [highValueApproved, setHighValueApproved] = useState(false);
  const [confirmingOrder, setConfirmingOrder] = useState(false);

  const logout = useCallback(() => {
    sessionStorage.removeItem("twiggy_token");
    setToken("");
    setProfile(null);
    setEmail("");
    setCart(null);
    setRestaurants([]);
    setSelectedRestaurant(null);
    setMenu([]);
  }, []);

  const refreshCart = useCallback(async (authToken: string) => {
    const result = await api.cart(authToken);
    setCart(result.cart);
  }, []);

  useEffect(() => {
    api.health()
      .then(result => setHealth(
        result.database === "connected" ? "Connected" : "Disconnected"
      ))
      .catch(() => setHealth("Unavailable"));
  }, []);

  useEffect(() => {
    if (!token) return;

    let cancelled = false;

    async function initialize() {
      try {
        const [me, cartResult] = await Promise.all([
          api.me(token),
          api.cart(token)
        ]);

        if (cancelled) return;

        setProfile(me.profile);
        setCart(cartResult.cart);

        const restaurantResult = await api.restaurants(
          token,
          me.profile.city
        );

        if (!cancelled) {
          setRestaurants(restaurantResult.restaurants);
        }
      } catch (err) {
        if (!cancelled) {
          logout();
          setError(err instanceof Error ? err.message : "Session expired");
        }
      }
    }

    void initialize();

    return () => {
      cancelled = true;
    };
  }, [token, logout]);

  useEffect(() => {
    if (selectedRestaurant && !menuLoading) {
      menuSectionRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "start"
      });
    }
  }, [selectedRestaurant, menuLoading]);

  function handleAuthenticated(result: AuthResult) {
    sessionStorage.setItem("twiggy_token", result.token);
    setEmail(result.email);
    setProfile(result.profile);
    setToken(result.token);
    setError("");
  }
  function startVoiceInput() {
    const speechWindow = window as SpeechWindow;
    const Recognition = speechWindow.SpeechRecognition || speechWindow.webkitSpeechRecognition;
    if (!Recognition) {
      setVoiceNotice("Voice input is not supported in this browser. Try Chrome or Edge.");
      return;
    }
    if (voiceListening) {
      recognitionRef.current?.stop();
      setVoiceListening(false);
      return;
    }
    const recognition = new Recognition();
    recognition.lang = "hi-IN";
    recognition.continuous = false;
    recognition.interimResults = false;
    recognition.onresult = event => {
      const transcript = Array.from(event.results).map(result => result[0]?.transcript ?? "").join(" ").trim();
      if (transcript) setChatInput(previous => previous ? previous + " " + transcript : transcript);
    };
    recognition.onerror = () => {
      setVoiceNotice("Could not capture speech. Please try again or type your request.");
      setVoiceListening(false);
    };
    recognition.onend = () => setVoiceListening(false);
    recognitionRef.current = recognition;
    setVoiceNotice("Speak in Hindi, Hinglish or English. Review the text before sending.");
    setVoiceListening(true);
    try { recognition.start(); } catch {
      setVoiceListening(false);
      setVoiceNotice("Microphone could not start. Check browser microphone permission.");
    }
  }

  function speakReply(messageId: string, content: string) {
    if (!("speechSynthesis" in window)) {
      setVoiceNotice("Spoken replies are not supported in this browser.");
      return;
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(content.replace(/[#*\x60]/g, " "));
    utterance.lang = /[\u0900-\u097F]/.test(content) ? "hi-IN" : "en-IN";
    utterance.onend = () => setSpeakingMessageId(current => current === messageId ? null : current);
    utterance.onerror = () => setSpeakingMessageId(current => current === messageId ? null : current);
    setSpeakingMessageId(messageId);
    window.speechSynthesis.speak(utterance);
  }

  function stopSpeaking() {
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    setSpeakingMessageId(null);
  }

  async function sendChatMessage(
    event?: FormEvent<HTMLFormElement>,
    overrideMessage?: string
  ) {
    event?.preventDefault();

    const message = (overrideMessage ?? chatInput).trim();
    if (!message || chatBusy) return;

    const timestamp = Date.now();
    const userMessageId = `user-${timestamp}`;
    const assistantMessageId = `assistant-${timestamp}`;

    setChatInput("");
    setChatBusy(true);

    setChatMessages(previous => [
      ...previous,
      {
        id: userMessageId,
        role: "user",
        content: message
      },
      {
        id: assistantMessageId,
        role: "assistant",
        content: ""
      }
    ]);

    let liveToolEvents: ChatToolEvent[] = [];

    try {
      const response = await api.chatStream(
        token,
        message,
        "main",
        (delta) => {
          setChatMessages(previous =>
            previous.map(item =>
              item.id === assistantMessageId
                ? { ...item, content: item.content + delta }
                : item
            )
          );
        },
        (tool) => {
          setChatMessages(previous =>
            previous.map(item =>
              item.id === assistantMessageId
                ? { ...item, activeTool: tool.name }
                : item
            )
          );
        },
        (toolEvent) => {
          liveToolEvents = [...liveToolEvents, toolEvent];

          setChatMessages(previous =>
            previous.map(item =>
              item.id === assistantMessageId
                ? {
                    ...item,
                    activeTool: undefined,
                    toolEvents: [...liveToolEvents]
                  }
                : item
            )
          );
        }
      );

      // Re-read the server cart after every chat turn so additions and
      // clear-cart operations are reflected in the sidebar.
      try {
        await refreshCart(token);
      } catch (refreshError) {
        console.error("Cart refresh failed:", refreshError);
      }

      setChatMessages(previous =>
        previous.map(item =>
          item.id === assistantMessageId
            ? {
                ...item,
                content: response.message,
                toolEvents: response.toolEvents,
                activeTool: undefined
              }
            : item
        )
      );

      if (response.pendingOrder) {
        setPendingOrder(response.pendingOrder);
        setHighValueApproved(false);
      }
    } catch (err) {
      setChatMessages(previous =>
        previous.map(item =>
          item.id === assistantMessageId
            ? {
                ...item,
                content:
                  err instanceof Error
                    ? `I couldn't complete that request: ${err.message}`
                    : "I couldn't complete that request. Please try again.",
                toolEvents: liveToolEvents,
                activeTool: undefined
              }
            : item
        )
      );
    } finally {
      setChatBusy(false);
    }
  }

  function handleCheckout() {
    setActiveView("chat");

    void sendChatMessage(
      undefined,
      "Proceed to checkout and generate an order preview using preview_order. Show the restaurant, items, quantities and total. Do not place the order."
    );
  }

  async function confirmPendingOrder() {
    if (!pendingOrder || confirmingOrder) return;

    const highValueRequired =
      pendingOrder.preview.requiresHighValueConfirmation === true;

    if (highValueRequired && !highValueApproved) return;

    setConfirmingOrder(true);

    try {
      const result = await api.confirmOrder(
        token,
        pendingOrder.confirmationId,
        highValueRequired
      );

      const orderId =
        typeof result.order === "object" &&
        result.order !== null &&
        "_id" in result.order &&
        typeof result.order._id === "string"
          ? result.order._id
          : "";

      setPendingOrder(null);
      setHighValueApproved(false);

      try {
        await refreshCart(token);
      } catch {
        // The order was already confirmed; cart refresh can be retried.
      }

      setChatMessages(previous => [
        ...previous,
        {
          id: `order-${Date.now()}`,
          role: "assistant",
          content: orderId
            ? `Your order has been placed successfully! Your order ID is ${orderId}.`
            : "Your order has been placed successfully!"
        }
      ]);
    } catch (err) {
      setChatMessages(previous => [
        ...previous,
        {
          id: `confirm-error-${Date.now()}`,
          role: "assistant",
          content:
            err instanceof Error
              ? `Order confirmation failed: ${err.message}`
              : "Order confirmation failed. Please try again."
        }
      ]);
    } finally {
      setConfirmingOrder(false);
    }
  }

  async function openMenu(restaurant: Restaurant) {
    setSelectedRestaurant(restaurant);
    setMenu([]);
    setMenuLoading(true);
    setNotice("");
    setError("");

    try {
      const result = await api.menu(token, restaurant.id);
      setMenu(result.dishes);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load menu");
    } finally {
      setMenuLoading(false);
    }
  }

  async function addDish(dish: Dish) {
    if (!dish.eligible) {
      setError("This dish does not meet your dietary or allergen restrictions.");
      return;
    }

    if (!selectedRestaurant?.is_open) {
      setError("This restaurant is currently closed.");
      return;
    }

    const existingRestaurantIds = new Set(
      (cart?.items ?? []).map(item => item.restaurantId)
    );

    if (
      existingRestaurantIds.size > 0 &&
      !existingRestaurantIds.has(dish.restaurant_id)
    ) {
      setError("Your cart contains dishes from another restaurant. Clear it before switching restaurants.");
      return;
    }

    setError("");

    try {
      const result = await api.addToCart(token, dish.id, 1);
      setCart(result.cart);
      setNotice(`${dish.name} added to your cart.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add dish");
    }
  }

  async function updateQuantity(dishId: string, quantity: number) {
    try {
      if (quantity < 1) {
        const result = await api.removeCartItem(token, dishId);
        setCart(result.cart);
      } else {
        const result = await api.updateCartItem(token, dishId, quantity);
        setCart(result.cart);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update cart");
    }
  }

  const filteredRestaurants = restaurants.filter(restaurant => {
    const query = search.trim().toLowerCase();

    return !query ||
      restaurant.name.toLowerCase().includes(query) ||
      restaurant.cuisine.toLowerCase().includes(query);
  });

  if (!token) {
    return (
      <AuthScreen onAuthenticated={handleAuthenticated}/>
    );
  }

  if (!profile) {
    return (
      <div className="loading-screen">
        <LoaderCircle className="spin" size={28}/>
        <span>Preparing your Genie experience...</span>
      </div>
    );
  }

  const cartItems = cart?.items ?? [];
  const highValueApprovalRequired =
    pendingOrder !== null &&
    (
      pendingOrder.preview.requiresHighValueConfirmation === true ||
      (
        typeof pendingOrder.preview.total === "number" &&
        pendingOrder.preview.total > 2000
      )
    );

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-mark"><Sparkles size={21}/></span>
          <span>Twiggy<span className="brand-accent">Genie</span></span>
        </div>

        <div className="sidebar-label">WORKSPACE</div>
        <button
          type="button"
          className={`nav-item nav-button ${activeView === "discover" ? "active" : ""}`}
          onClick={() => setActiveView("discover")}
        >
          <Utensils size={18}/> Discover food
        </button>
        <button
          type="button"
          className={`nav-item nav-button ${activeView === "chat" ? "active" : ""}`}
          onClick={() => setActiveView("chat")}
        >
          <MessageCircle size={18}/> Genie assistant
        </button>
        <div className="nav-item">
          <ShoppingBag size={18}/> My cart
        </div>

        <div className="sidebar-bottom">
          <div className="profile-card">
            <div className="avatar">
              {(email || "G").charAt(0).toUpperCase()}
            </div>
            <div className="profile-details">
              <strong>{email || "Twiggy user"}</strong>
              <span>{profile.city} · {profile.diet}</span>
            </div>
          </div>
          <button className="logout-button" onClick={logout}>
            <LogOut size={17}/> Sign out
          </button>
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <div className="location">
            <MapPin size={17}/>
            <span>{profile.city}</span>
            <span className="location-tag">Delivery area</span>
          </div>
          <div className="status-area">
            <span className={`status-dot ${
              health === "Connected" ? "online" : ""
            }`}/>
            <span>Commerce API {health}</span>
          </div>
        </header>

        {activeView === "discover" ? (
        <div className="content-area">
          <section className="welcome-section">
            <div>
              <span className="eyebrow">YOUR FOOD DISCOVERY SPACE</span>
              <h1>Good food.<br/><span>Zero guesswork.</span></h1>
              <p>
                Discover meals that respect your preferences, every time.
              </p>
            </div>
            <div className="welcome-decoration">
              <div className="decoration-orbit orbit-one"/>
              <div className="decoration-orbit orbit-two"/>
              <div className="decoration-center"><Sparkles size={35}/></div>
            </div>
          </section>

          {agentInfoVisible && (
            <section className="agent-banner">
              <div className="agent-icon"><Sparkles size={20}/></div>
              <div className="agent-banner-text">
                <strong>Meet Genie, your food companion</strong>
                <span>
                  Genie is ready to help. Discover restaurants, manage your
                  cart and place orders through natural-language conversations.
                </span>
              </div>
              <button
                aria-label="Dismiss information"
                className="dismiss-button"
                onClick={() => setAgentInfoVisible(false)}
              >
                ×
              </button>
            </section>
          )}

          {(error || notice) && (
            <div className={error ? "alert error-alert" : "alert success-alert"}>
              <span>{error || notice}</span>
              <button onClick={() => { setError(""); setNotice(""); }}>
                ×
              </button>
            </div>
          )}

          <section className="restaurant-section">
            <div className="section-heading">
              <div>
                <span className="eyebrow">CURATED FOR YOUR CITY</span>
                <h2>Explore restaurants</h2>
              </div>
              <span className="result-count">
                {filteredRestaurants.length} restaurants
              </span>
            </div>

            <div className="search-box">
              <Search size={19}/>
              <input
                value={search}
                onChange={event => setSearch(event.target.value)}
                placeholder="Search restaurants or cuisines..."
              />
              {search && (
                <button onClick={() => setSearch("")}>Clear</button>
              )}
            </div>

            {loading && (
              <div className="inline-loading">
                <LoaderCircle className="spin"/> Loading restaurants...
              </div>
            )}

            {!filteredRestaurants.length && (
              <div className="empty-state">
                No restaurants match your search.
              </div>
            )}

            <div className="restaurant-grid">
              {filteredRestaurants.map(restaurant => (
                <button
                  className={`restaurant-card ${
                    selectedRestaurant?.id === restaurant.id ? "selected" : ""
                  }`}
                  key={restaurant.id}
                  onClick={() => void openMenu(restaurant)}
                >
                  <div className="restaurant-visual">
                    <div className="restaurant-visual-icon">
                      <Utensils size={26}/>
                    </div>
                    <span className="cuisine-pill">{restaurant.cuisine}</span>
                    {!restaurant.is_open && (
                      <span className="closed-pill">Closed</span>
                    )}
                  </div>
                  <div className="restaurant-card-body">
                    <div className="restaurant-title-row">
                      <strong>{restaurant.name}</strong>
                      <span className="rating"><Star size={13} fill="currentColor"/>{restaurant.rating.toFixed(1)}</span>
                    </div>
                    <div className="restaurant-meta">
                      <span><Clock size={14}/>{restaurant.etaMinutes} min</span>
                      <span>{restaurant.matchingDishCount} dishes</span>
                    </div>
                    <div className="restaurant-open-row">
                      <span className={restaurant.is_open ? "open-text" : "closed-text"}>
                        {restaurant.is_open ? "Accepting orders" : "Currently closed"}
                      </span>
                      <ArrowRight size={16}/>
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </section>

          {selectedRestaurant && (
            <section ref={menuSectionRef} className="menu-section">
              <div className="section-heading">
                <div>
                  <span className="eyebrow">MENU · {selectedRestaurant.id}</span>
                  <h2>{selectedRestaurant.name}</h2>
                  <p className="muted">{selectedRestaurant.cuisine}</p>
                </div>
                <button
                  className="text-button"
                  onClick={() => {
                    setSelectedRestaurant(null);
                    setMenu([]);
                  }}
                >
                  Close menu ×
                </button>
              </div>

              {menuLoading ? (
                <div className="inline-loading">
                  <LoaderCircle className="spin"/> Loading menu...
                </div>
              ) : (
                <div className="dish-list">
                  {menu.map(dish => (
                    <div className="dish-row" key={dish.id}>
                      <div className="dish-type">
                        <span className={`food-indicator ${dish.veg_type === "veg" ? "veg" : dish.veg_type === "egg" ? "egg" : "nonveg"}`}/>
                      </div>
                      <div className="dish-info">
                        <strong>{dish.name}</strong>
                        <span>
                          Spice {dish.spice_level}/5 · Prep {dish.prep_minutes} min
                        </span>
                        {!dish.eligible && (
                          <small className="restriction-note">
                            {dish.ineligibleReasons.join(" · ")}
                          </small>
                        )}
                        {dish.jain_friendly && (
                          <small className="jain-note">Jain friendly</small>
                        )}
                      </div>
                      <strong className="dish-price">{money(dish.price)}</strong>
                      <button
                        className="add-button"
                        disabled={!dish.eligible || !selectedRestaurant.is_open}
                        onClick={() => void addDish(dish)}
                        title={!dish.eligible ? "Does not meet your restrictions" : "Add to cart"}
                      >
                        <Plus size={17}/>
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}
        </div>
        ) : (
          <section className="genie-chat-page">
            <div className="genie-chat-heading">
              <span className="eyebrow">YOUR FOOD COMPANION</span>
              <h1>Ask Genie.</h1>
              <p>Tell me what you want to eat. I'll search real restaurants and menus for you.</p>
            </div>

            <div className="genie-chat-panel">
              <div className="genie-chat-messages">
                {chatMessages.map(message => (
                  <div className={`genie-message ${message.role}`} key={message.id}>
                    <div className="genie-message-icon">
                      {message.role === "assistant"
                        ? <Sparkles size={17}/>
                        : <MessageCircle size={17}/>}
                    </div>

                    <div className="genie-message-content">
                      {message.activeTool && (
                        <div className="genie-thinking">
                          <LoaderCircle className="spin" size={15}/>
                          Genie is calling {message.activeTool}...
                        </div>
                      )}

                      {message.role === "assistant" ? (
                        <><ReactMarkdown>{message.content}</ReactMarkdown>{message.content.trim() && <><button type="button" className="text-button" onClick={() => speakReply(message.id, message.content)}><Volume2 size={14}/> Listen again</button>{speakingMessageId === message.id && <button type="button" className="text-button" onClick={stopSpeaking}><VolumeX size={14}/> Stop speaking</button>}</>}</>
                      ) : (
                        <p>{message.content}</p>
                      )}

                      {message.toolEvents && message.toolEvents.length > 0 && (
                        <div className="genie-tool-events">
                          <strong>Genie activity</strong>
                          {message.toolEvents.map((tool, index) => (
                            <details className="genie-tool-event" key={`${tool.name}-${index}`}>
                              <summary>
                                <span className="tool-status-dot"/>
                                <code>{tool.name}</code>
                                <span className={tool.status === "success" ? "tool-success" : "tool-error"}>
                                  {tool.status}
                                </span>
                              </summary>
                              <pre>{tool.summary}</pre>
                            </details>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                ))}

                {chatBusy && (
                  <div className="genie-thinking">
                    <LoaderCircle className="spin" size={17}/>
                    Genie is thinking and checking available tools...
                  </div>
                )}
              </div>

              {pendingOrder && (
                <div className="genie-order-preview">
                  <div className="preview-heading">
                    <ShieldCheck size={19}/>
                    <strong>Review your order</strong>
                  </div>

                  <p>Please review your order before confirming placement.</p>

                  {Array.isArray(pendingOrder.preview.items) &&
                    pendingOrder.preview.items.map((rawItem, index) => {
                      if (typeof rawItem !== "object" || rawItem === null) {
                        return null;
                      }

                      const item = rawItem as Record<string, unknown>;
                      const name =
                        typeof item.name === "string"
                          ? item.name
                          : typeof item.dishName === "string"
                            ? item.dishName
                            : "Food item";

                      const quantity =
                        typeof item.quantity === "number" ? item.quantity : 1;

                      const price =
                        typeof item.lineTotal === "number"
                          ? item.lineTotal
                          : typeof item.total === "number"
                            ? item.total
                            : null;

                      return (
                        <div className="preview-item" key={`${name}-${index}`}>
                          <span>{name} × {quantity}</span>
                          {price !== null && <strong>{money(price)}</strong>}
                        </div>
                      );
                    })}

                  <div className="preview-total">
                    <span>Order total</span>
                    <strong>
                      {typeof pendingOrder.preview.total === "number"
                        ? money(pendingOrder.preview.total)
                        : "See order preview"}
                    </strong>
                  </div>

                  {highValueApprovalRequired && (
                    <label className="high-value-approval">
                      <input
                        type="checkbox"
                        checked={highValueApproved}
                        onChange={event => setHighValueApproved(event.target.checked)}
                      />
                      I separately approve this order above ₹2,000.
                    </label>
                  )}

                  <div className="preview-actions">
                    <button
                      className="primary-button"
                      type="button"
                      disabled={
                        confirmingOrder ||
                        (highValueApprovalRequired &&
                          !highValueApproved)
                      }
                      onClick={() => void confirmPendingOrder()}
                    >
                      {confirmingOrder ? "Placing order..." : "Confirm and place order"}
                    </button>

                    <button
                      className="text-button"
                      type="button"
                      disabled={confirmingOrder}
                      onClick={() => {
                        setPendingOrder(null);
                        setHighValueApproved(false);
                      }}
                    >
                      Not now
                    </button>
                  </div>
                </div>
              )}

              <div className="genie-suggestions">
                <button
                  type="button"
                  onClick={() => setChatInput("Find highly rated vegetarian restaurants in Chennai.")}
                >
                  Find vegetarian food
                </button>
                <button
                  type="button"
                  onClick={() => setChatInput("Show me non-vegetarian restaurants in Chennai.")}
                >
                  Find non-veg food
                </button>
                <button
                  type="button"
                  onClick={() => setChatInput("Show my current cart.")}
                >
                  View my cart
                </button>
              </div>

              {voiceNotice && <p className="genie-chat-note">{voiceNotice}</p>}
              <form className="genie-chat-form" onSubmit={sendChatMessage}>
                <button type="button" className="text-button" onClick={startVoiceInput} disabled={chatBusy} aria-label={voiceListening ? "Stop voice input" : "Start voice input"}><Mic size={18}/>{voiceListening ? "Listening…" : "Speak"}</button>
                <textarea
                  rows={2}
                  value={chatInput}
                  onChange={event => setChatInput(event.target.value)}
                  placeholder="Ask Genie what you'd like to eat..."
                  maxLength={2000}
                  disabled={chatBusy}
                />
                <button
                  className="primary-button"
                  type="submit"
                  disabled={chatBusy || !chatInput.trim()}
                >
                  {chatBusy
                    ? <LoaderCircle className="spin" size={18}/>
                    : <ArrowRight size={18}/>}
                  Send
                </button>
              </form>

              <p className="genie-chat-note">
                Genie uses your saved dietary preferences. Orders are placed only after your explicit confirmation.
              </p>
            </div>
          </section>
        )}
      </main>

      <aside className="cart-sidebar">
        <div className="cart-heading">
          <div>
            <span className="eyebrow">YOUR SELECTION</span>
            <h2>My cart <span className="cart-count">{cartItems.length}</span></h2>
          </div>
          <ShoppingBag size={22}/>
        </div>

        <div className="cart-security">
          <ShieldCheck size={16}/>
          <span>Diet and allergen checks enforced</span>
        </div>

        <div className="cart-body">
          {!cartItems.length ? (
            <div className="cart-empty">
              <div className="cart-empty-icon"><ShoppingBag size={27}/></div>
              <strong>Your cart is waiting</strong>
              <span>Explore restaurants and add a dish to get started.</span>
            </div>
          ) : (
            cartItems.map(item => (
              <div className="cart-line" key={item.dishId}>
                <div className="cart-line-details">
                  <strong>{item.name}</strong>
                  <span>{money(item.unitPrice)} each</span>
                  <div className="quantity-controls">
                    <button
                      aria-label="Decrease quantity"
                      onClick={() => void updateQuantity(item.dishId, item.quantity - 1)}
                    >
                      <Minus size={13}/>
                    </button>
                    <span>{item.quantity}</span>
                    <button
                      aria-label="Increase quantity"
                      onClick={() => void updateQuantity(item.dishId, item.quantity + 1)}
                    >
                      <Plus size={13}/>
                    </button>
                  </div>
                </div>
                <div className="cart-line-end">
                  <strong>{money(item.unitPrice * item.quantity)}</strong>
                  <button
                    aria-label={`Remove ${item.name}`}
                    className="remove-button"
                    onClick={() => void updateQuantity(item.dishId, 0)}
                  >
                    <Trash2 size={15}/>
                  </button>
                </div>
              </div>
            ))
          )}
        </div>

        <div className="cart-footer">
          <div className="cart-total-row">
            <span>Subtotal</span>
            <strong>{money(cart?.total ?? 0)}</strong>
          </div>
          <div className="cart-total-row muted-total">
            <span>Delivery charges</span>
            <span>Calculated at checkout</span>
          </div>
          <div className="cart-total-row grand-total">
            <span>Cart total</span>
            <strong>{money(cart?.total ?? 0)}</strong>
          </div>

         <button
  type="button"
  className="checkout-placeholder"
  disabled={!cartItems.length || chatBusy}
  onClick={handleCheckout}
>
  <Sparkles size={17}/>
  Order with Genie
  <span className="coming-soon">GO</span>
</button>

          <p className="cart-footnote">
            You'll review and approve the complete order before placement.
          </p>
        </div>
      </aside>
    </div>
  );
}

export default App;
