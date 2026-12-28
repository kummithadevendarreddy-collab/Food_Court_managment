import { useEffect, useMemo, useState } from "react";
import "./App.css";
import Admin from "./Admin";

const API_BASE = "";

const categories = [
  "All",
  "South Indian",
  "Rice",
  "Fast Food",
  "Pizza",
  "Desserts",
  "Drinks",
];

function App() {
  
const [stalls, setStalls] = useState([]);
const [foods, setFoods] = useState([]);
const [category, setCategory] = useState("All");
const [search, setSearch] = useState("");
const [stallFilter, setStallFilter] = useState("All");
const [cart, setCart] = useState([]);
const [cartOpen, setCartOpen] = useState(false);
const [loading, setLoading] = useState(true);
const [error, setError] = useState("");
const [showAdmin, setShowAdmin] = useState(false);
const [checkoutOpen, setCheckoutOpen] = useState(false);
const [customerName, setCustomerName] = useState("");
const [tableNumber, setTableNumber] = useState("");
const [paymentMethod, setPaymentMethod] = useState("counter");
const [checkoutLoading, setCheckoutLoading] = useState(false);
const [checkoutError, setCheckoutError] = useState("");
const [checkoutResult, setCheckoutResult] = useState(null);
const [pendingOnlineCheckout, setPendingOnlineCheckout] = useState(null);


useEffect(() => {
  let cancelled = false;

  async function loadFoodCourt() {
    try {
      const [stallsResponse, menuResponse] = await Promise.all([
        fetch(`${API_BASE}/api/stalls`),
        fetch(`${API_BASE}/api/menu`),
      ]);

      if (!stallsResponse.ok || !menuResponse.ok) {
        throw new Error("Unable to load stalls or menu.");
      }

      const [stallsData, foodsData] = await Promise.all([
        stallsResponse.json(),
        menuResponse.json(),
      ]);

      if (!cancelled) {
        setStalls(stallsData);
        setFoods(foodsData);
        setError("");
      }
    } catch (err) {
      if (!cancelled) {
        setError(err.message || "Could not connect to the backend.");
      }
    } finally {
      if (!cancelled) {
        setLoading(false);
      }
    }
  }

  loadFoodCourt();

  const intervalId = setInterval(loadFoodCourt, 10000);

  return () => {
    cancelled = true;
    clearInterval(intervalId);
  };
}, []);

const filteredFoods = useMemo(
  () =>
    foods.filter((food) => {
      const matchesCategory = category === "All" || food.category === category;

      const matchesStall = stallFilter === "All" || food.stallId === Number(stallFilter);

      const matchesSearch = `${food.name} ${food.description} ${food.category}`.toLowerCase().includes(search.toLowerCase());
return matchesCategory && matchesStall && matchesSearch;}),[foods, category, stallFilter, search]);
const cartCount = cart.reduce((sum, item) => sum + item.quantity,0);
const subtotal = cart.reduce((sum, item) => sum + item.price * item.quantity,0);
const unavailableCartItems = cart.filter((item) => {
  const currentFood = foods.find((food) => food.id === item.id);
  return !currentFood || currentFood.isAvailable === false;
});

const hasUnavailableItems = unavailableCartItems.length > 0;


  
function addToCart(food) {
  if (food.isAvailable === false) return;

  setCart((current) => {
    const existing = current.find((item) => item.id === food.id);

    if (existing) {
      return current.map((item) =>
        item.id === food.id
          ? { ...item, quantity: item.quantity + 1 }
          : item
      );
    }

    return [...current, { ...food, quantity: 1 }];
  });
}


  function changeQuantity(id, amount) {
    setCart((current) => current
      .map((item) => item.id === id
        ? { ...item, quantity: item.quantity + amount }
        : item)
      .filter((item) => item.quantity > 0));
  }
  function getCartQuantity(foodId) {
    return cart.find((item) => item.id === foodId)?.quantity ?? 0;
  }

  function resetFilters() {
    setCategory("All");
    setSearch("");
    setStallFilter("All");
  }

  
async function openRazorpayCheckout(checkoutData) {
  if (!window.Razorpay) {
    setCheckoutError(
      "Razorpay Checkout did not load. Please refresh and try again."
    );
    return;
  }

  if (!checkoutData?.razorpay?.key_id ||
      !checkoutData?.razorpay?.order_id) {
    setCheckoutError(
      "Razorpay order details are missing. Please check the backend response."
    );
    return;
  }

  const options = {
    key: checkoutData.razorpay.key_id,
    amount: checkoutData.razorpay.amount,
    currency: checkoutData.razorpay.currency,
    name: "FoodieHub",
    description: `Checkout #${checkoutData.checkout_id}`,
    order_id: checkoutData.razorpay.order_id,

    prefill: {
      name: checkoutData.customer_name,
    },

    theme: {
      color: "#365d46",
    },

    handler: async function (response) {
      setCheckoutLoading(true);
      setCheckoutError("");

      try {
        const verifyResponse = await fetch(
          `${API_BASE}/api/payments/verify`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              checkout_id: checkoutData.checkout_id,
              razorpay_payment_id: response.razorpay_payment_id,
              razorpay_order_id: response.razorpay_order_id,
              razorpay_signature: response.razorpay_signature,
            }),
          }
        );

        const verification = await verifyResponse.json();

        if (!verifyResponse.ok) {
          throw new Error(
            verification.detail || "Payment verification failed."
          );
        }

        if (verification.payment_status !== "paid") {
          throw new Error(
            verification.message ||
              "Payment is not confirmed yet. Please try again."
          );
        }

        setCheckoutResult({
          ...checkoutData,
          payment_status: "paid",
          message: "Payment successful! Your order is confirmed.",
        });

        setPendingOnlineCheckout(null);
        setCart([]);
      } catch (err) {
        setCheckoutError(
          err.message || "Unable to verify payment. Please contact support."
        );
      } finally {
        setCheckoutLoading(false);
      }
    },

    modal: {
      ondismiss: function () {
        setCheckoutError(
          "Payment was not completed. You can retry the payment."
        );
      },
    },
  };

  const razorpay = new window.Razorpay(options);

  razorpay.on("payment.failed", function (response) {
    setCheckoutError(
      response.error?.description ||
        "Payment failed. Please try another payment method."
    );
  });

  razorpay.open();
}

async function submitCheckout(event) {
  event.preventDefault();
  setCheckoutLoading(true);
  setCheckoutError("");

  try {
    // Retry the existing online checkout instead of creating
    // a duplicate order.
    if (paymentMethod === "online" && pendingOnlineCheckout) {
      await openRazorpayCheckout(pendingOnlineCheckout);
      return;
    }

    const response = await fetch(`${API_BASE}/api/checkout`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        customer_name: customerName.trim(),
        table_number: tableNumber.trim() || null,
        payment_method: paymentMethod,
        items: cart.map((item) => ({
          menu_item_id: item.id,
          quantity: item.quantity,
        })),
      }),
    });

    const result = await response.json();

    if (!response.ok) {
      throw new Error(
        typeof result.detail === "string"
          ? result.detail
          : "Unable to place your order. Please try again."
      );
    }

    if (paymentMethod === "online") {
      if (!result.razorpay) {
        throw new Error(
          "The backend did not return Razorpay payment details."
        );
      }

      setPendingOnlineCheckout(result);
      await openRazorpayCheckout(result);
      return;
    }

    // Keep the existing counter-payment behavior.
    setCheckoutResult(result);
    setCart([]);
  } catch (err) {
    setCheckoutError(
      err.message || "Could not connect to the backend."
    );
  } finally {
    setCheckoutLoading(false);
  }
}

  function closeCheckout() {
    setCheckoutOpen(false);
    setCheckoutResult(null);
    setCheckoutError("");
  }

  if (showAdmin) {
    return <Admin onBack={() => setShowAdmin(false)} />;
  }

  return (
    <div className="app">
      <header className="navbar">
        <a className="brand" href="#">
          <span className="brand-icon">🍽️</span>
          <span>Foodie<span className="brand-accent">Hub</span></span>
        </a>
        <span className="nav-label">YOUR FOOD COURT, ONE PLACE</span>
        <button className="admin-nav-button"onClick={() => setShowAdmin(true)}>Admin Dashboard</button>
        <button className="cart-button" onClick={() => setCartOpen(true)}>
          🛒 Cart <span className="cart-count">{cartCount}</span>
        </button>
      </header>

      <main className="main-content">
        {loading && (
        <p className="status-message">Loading food court menu...</p>
      )}

      {error && (
        <div className="status-message error-message">
          {error}
          <button onClick={() => window.location.reload()}>
            Retry
          </button>
        </div>
      )}
        <section className="hero">
          <div className="hero-copy">
            <span className="eyebrow">GOOD FOOD. GREAT MOOD.</span>
            <h1>Your cravings,<br />all in <span>one place.</span></h1>
            <p>Explore your favourite stalls, discover delicious food, and order your next meal.</p>
            <a className="hero-link" href="#menu">Explore the menu ↓</a>
          </div>
          <div className="hero-art" aria-label="Food illustration">
            <span className="hero-orbit orbit-one" />
            <span className="hero-orbit orbit-two" />
            <span className="hero-food">🍜</span>
            <span className="floating-food food-one">🥑</span>
            <span className="floating-food food-two">🍅</span>
            <span className="floating-food food-three">🥢</span>
          </div>
        </section>

        <section className="stalls-section">
          <div className="section-heading">
            <div>
              <span className="eyebrow">EXPLORE</span>
              <h2>Popular food stalls</h2>
            </div>
            <button className="text-button" onClick={resetFilters}>View all stalls ↗</button>
          </div>

          <div className="stall-grid">
            {stalls.map((stall) => (
              <button
                key={stall.id}
                className={`stall-card ${stallFilter === String(stall.id) ? "selected" : ""}`}
                onClick={() => {
                  setStallFilter(stallFilter === String(stall.id) ? "All" : String(stall.id));
                  setCategory("All");
                }}
              >
                <span className="stall-emoji">{stall.emoji}</span>
                <span className="stall-info">
                  <strong>{stall.name}</strong>
                  <small>{stall.type}</small>
                  <small>⭐ {stall.rating} · {stall.time}</small>
                </span>
                <span className="stall-arrow">↗</span>
              </button>
            ))}
          </div>
        </section>

        <section className="menu-section" id="menu">
          <div className="section-heading menu-heading">
            <div>
              <span className="eyebrow">MADE FOR YOUR HUNGER</span>
              <h2>Find your favourite</h2>
            </div>
            <label className="search-box">
              <span>⌕</span>
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search dishes..."
                aria-label="Search dishes"
              />
            </label>
          </div>

          <div className="category-list">
            {categories.map((item) => (
              <button
                key={item}
                className={`category-button ${category === item ? "active" : ""}`}
                onClick={() => setCategory(item)}
              >
                {item}
              </button>
            ))}
          </div>

          <div className="food-grid">
            {filteredFoods.map((food) => {
              const stall = stalls.find((item) => item.id === food.stallId);
              return (
                <article className="food-card" key={food.id}>
                  <div className={`food-art food-art-${food.id}`}>
                    <span>{food.emoji}</span>
                    <span className="food-tag">{food.category}</span>
                  </div>
                  <div className="food-details">
                    <small className="food-stall">{stall?.name ?? "Food Court"}</small>
                    <h3>{food.name}</h3>
                    <p>{food.description}</p>
                    <div className="food-footer">
                      {food.isAvailable === false ? (
                        <span className="unavailable-message" role="status">
                          Currently unavailable
                        </span>
                      ) : getCartQuantity(food.id) === 0 ? (
                        <button
                          type="button"
                          className="add-button"
                          onClick={() => addToCart(food)}
                        >
                          + Add
                        </button>
                      ) : (
                        <div className="quantity-control card-quantity">
                          <button
                            type="button"
                            aria-label={`Remove one ${food.name}`}
                            onClick={() => changeQuantity(food.id, -1)}
                          >
                            −
                          </button>

                          <span>{getCartQuantity(food.id)}</span>

                          <button
                            type="button"
                            aria-label={`Add one ${food.name}`}
                            onClick={() => addToCart(food)}
                          >
                            +
                          </button>
                        </div>
                      )}
                      <strong className="food-price">₹{food.price}</strong>
                    </div>

                  </div>
                </article>
              );
            })}
          </div>

          {!loading && !error && filteredFoods.length === 0 && (
            <div className="empty-state">
              <span>🔎</span>
              <h3>No dishes found</h3>
              <p>Try another search or category.</p>
              <button className="add-button" onClick={resetFilters}>Clear filters</button>
            </div>
          )}
        </section>
      </main>

      <footer className="footer">
        <a className="brand" href="#">🍽️ Foodie<span className="brand-accent">Hub</span></a>
        <p>Good food brings everyone together.</p>
        <span>© 2026 FoodieHub · Demo project</span>
      </footer>

      {cartOpen && (
        <div className="cart-overlay" onClick={() => setCartOpen(false)}>
          <aside className="cart-panel" onClick={(e) => e.stopPropagation()}>
            <div className="cart-header">
              <div>
                <span className="eyebrow">YOUR ORDER</span>
                <h2>Shopping cart</h2>
              </div>
              <button className="close-button" onClick={() => setCartOpen(false)}>✕</button>
            </div>

            {cart.length === 0 ? (
              <div className="empty-state">
                <span>🛒</span>
                <h3>Your cart is empty</h3>
                <p>Add some delicious food to get started.</p>
              </div>
            ) : (
              <>
                <div className="cart-items">
                  {cart.map((item) => (
                    <div className="cart-item" key={item.id}>
                      <span className="cart-item-emoji">{item.emoji}</span>
                      <div className="cart-item-info">
                        <strong>{item.name}</strong>
                        {foods.find((food) => food.id === item.id)?.isAvailable === false && (
                          <p className="unavailable-message" role="alert">
                            Currently unavailable. Remove this item to continue.
                          </p>
                        )}
                        <small>₹{item.price} each</small>
                        <div className="quantity-control">
                          <button type="button" onClick={() => changeQuantity(item.id, -1)}>−</button>
                          <span>{item.quantity}</span>
                          <button type="button" onClick={() => changeQuantity(item.id, 1)}>+</button>
                        </div>
                      </div>
                      <strong>₹{item.price * item.quantity}</strong>
                    </div>
                  ))}
                </div>
                <div className="cart-summary">
                  <div><span>Subtotal</span><strong>₹{subtotal}</strong></div>
                  <small>Taxes and applicable fees will be calculated at checkout.</small>
                  {hasUnavailableItems && (
                    <p className="unavailable-message" role="alert">
                      Some items are no longer available. Remove them from your cart
                      before proceeding to checkout.
                    </p>
                  )}
                  
                    <button
                      className="checkout-button"
                      disabled={cart.length === 0 || hasUnavailableItems}
                      onClick={() => {
                        if (hasUnavailableItems) return;
                        setCartOpen(false);
                        setCheckoutError("");
                        setCheckoutOpen(true);
                      }}
                    >Proceed to checkout · ₹{subtotal} </button>
                </div>
              </>
            )}
          </aside>
        </div>
      )}

      {checkoutOpen && (
        <div className="checkout-overlay" onClick={closeCheckout}>
          <section className="checkout-panel" onClick={(event) => event.stopPropagation()}>
            <div className="checkout-heading">
              <div>
                <span className="eyebrow">{checkoutResult ? "ORDER CONFIRMED" : "ALMOST THERE"}</span>
                <h2>{checkoutResult ? "Thank you for your order!" : "Checkout"}</h2>
              </div>
              <button className="close-button" onClick={closeCheckout} aria-label="Close checkout">✕</button>
            </div>

            {checkoutResult ? (
              <div className="checkout-success">
                <div className="success-icon">✓</div>
                <p className="success-message">{checkoutResult.message}</p>
                <div className="confirmation-card">
                  <span>Checkout ID</span>
                  <strong>#{checkoutResult.checkout_id}</strong>
                  <span>Customer</span>
                  <strong>{checkoutResult.customer_name}</strong>
                  <span>Total amount</span>
                  <strong className="confirmation-total">₹{checkoutResult.total_amount}</strong>
                  <span>Payment status</span>
                  <strong className="payment-pending">{checkoutResult.payment_status}</strong>
                </div>
                <h3 className="stall-orders-title">Your stall orders</h3>
                <div className="confirmation-orders">
                  {checkoutResult.orders.map((order) => {
                    const orderStall = stalls.find((stall) => stall.id === order.stall_id);
                    return (
                      <div className="confirmation-order" key={order.order_id}>
                        <div>
                          <strong>{orderStall?.name || `Stall ${order.stall_id}`}</strong>
                          <small>Order #{order.order_id} · {order.status.replaceAll("_", " ")}</small>
                        </div>
                        <strong>₹{order.subtotal}</strong>
                      </div>
                    );
                  })}
                </div>
                {checkoutResult.payment_method === "online" && checkoutResult.payment_status !== "paid" && (
                  <p className="payment-note">
                    Payment is pending confirmation. Please verify your payment status before placing another order.
                  </p>
                )}
                <button className="checkout-button" onClick={closeCheckout}>Continue browsing</button>
              </div>
            ) : (
              <form className="checkout-form" onSubmit={submitCheckout}>
                <div className="checkout-cart-preview">
                  <div className="checkout-preview-heading">
                    <strong>Order summary</strong>
                    <span>{cartCount} item{cartCount === 1 ? "" : "s"}</span>
                  </div>
                  {cart.map((item) => {
                    const itemStall = stalls.find((stall) => stall.id === item.stallId);
                    return (
                      <div className="checkout-preview-item" key={item.id}>
                        <div>
                          <strong>{item.name} × {item.quantity}</strong>
                          <small>{itemStall?.name || "Food Court"}</small>
                        </div>
                        <strong>₹{item.price * item.quantity}</strong>
                      </div>
                    );
                  })}
                  <div className="checkout-preview-total">
                    <span>Total</span><strong>₹{subtotal}</strong>
                  </div>
                </div>

                <label className="checkout-field">
                  Customer name
                  <input
                    type="text"
                    value={customerName}
                    onChange={(event) => setCustomerName(event.target.value)}
                    placeholder="Enter your full name"
                    minLength={2}
                    maxLength={100}
                    required
                  />
                </label>
                <label className="checkout-field">
                  Table number <span className="optional-label">(optional)</span>
                  <input
                    type="text"
                    value={tableNumber}
                    onChange={(event) => setTableNumber(event.target.value)}
                    placeholder="e.g. T01"
                    maxLength={30}
                  />
                </label>

                <fieldset className="payment-options">
                  <legend>Payment method</legend>
                  <label className={`payment-option ${paymentMethod === "counter" ? "selected" : ""}`}>
                    <input
                      type="radio"
                      name="paymentMethod"
                      value="counter"
                      checked={paymentMethod === "counter"}
                      onChange={(event) => setPaymentMethod(event.target.value)}
                    />
                    <span>💵</span>
                    <span><strong>Pay at counter</strong><small>Pay when you reach the counter</small></span>
                  </label>
                  <label className={`payment-option ${paymentMethod === "online" ? "selected" : ""}`}>
                    <input
                      type="radio"
                      name="paymentMethod"
                      value="online"
                      checked={paymentMethod === "online"}
                      onChange={(event) => setPaymentMethod(event.target.value)}
                    />
                    <span>💳</span>
                    <span><strong>Online payment</strong><small>UPI, cards and other available methods</small></span>
                  </label>
                </fieldset>

                {checkoutError && <div className="checkout-error" role="alert">{checkoutError}</div>}
                {hasUnavailableItems && (
                  <div className="checkout-error" role="alert">
                    {unavailableCartItems.map((item) => item.name).join(", ")}
                    {" "}is no longer available. Please return to your cart and remove
                    the unavailable item(s).
                  </div>
                )}
                <button className="checkout-button" type="submit" disabled={checkoutLoading || cart.length === 0 || hasUnavailableItems}>
                  {checkoutLoading ? "Placing order..." : `Place order · ₹${subtotal}`}
                </button>
                <p className="checkout-legal">Your order will be sent to the relevant stalls. Payment remains pending until confirmed.</p>
              </form>
            )}
          </section>
        </div>
      )}
    </div>
  );
}

export default App;