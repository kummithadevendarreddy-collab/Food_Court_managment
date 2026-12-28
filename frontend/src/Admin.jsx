
import { useEffect, useState } from "react";
import "./Admin.css";

const API = "";

const emptyForm = {
  name: "",
  stall_id: "",
  category: "South Indian",
  price: "",
  emoji: "🍽️",
  description: "",
};

function Admin({ onBack }) {
  const [stalls, setStalls] = useState([]);
  const [items, setItems] = useState([]);
  const [form, setForm] = useState(emptyForm);
  const [search, setSearch] = useState("");
  const [filterStall, setFilterStall] = useState("All");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [editingId, setEditingId] = useState(null);
  const [editForm, setEditForm] = useState({});
  const [token, setToken] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [loginLoading, setLoginLoading] = useState(false);
  const [orders, setOrders] = useState([]);
  const [ordersLoading, setOrdersLoading] = useState(false);

  const emptyStallForm = {
    name: "",
    type: "",
    time: "15–20 min",
    emoji: "🍽️",
  };
  const [stallForm, setStallForm] = useState(emptyStallForm);
  const [stallEditingId, setStallEditingId] = useState(null);
  const [stallEditForm, setStallEditForm] = useState({});
  const [stallSaving, setStallSaving] = useState(false);

  async function handleLogin(event) {
    event.preventDefault();
    setError("");
    setLoginLoading(true);

    try {
        const response = await fetch(`${API}/api/admin/login`, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
        },
        body: JSON.stringify({ username, password }),
        });

        const data = await response.json();

        if (!response.ok) {
        throw new Error(data.detail || "Login failed.");
        }

        setToken(data.access_token);
        setPassword("");
        setMessage("Login successful.");
    } catch (err) {
        setError(err.message || "Could not log in.");
    } finally {
        setLoginLoading(false);
    }
    }

  
  async function loadData() {
    setLoading(true);
    setError("");

    try {
      const [stallResponse, menuResponse] = await Promise.all([
        fetch(`${API}/api/admin/stalls`, {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }),
        fetch(`${API}/api/admin/menu`, {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }),
      ]);

      if (!stallResponse.ok || !menuResponse.ok) {
        const data = await menuResponse.json().catch(() => ({}));
        throw new Error( 
          data.detail || "Unable to load stalls or menu items."
        );
      }

      const [stallData, menuData] = await Promise.all([
        stallResponse.json(),
        menuResponse.json(),
      ]);

      setStalls(stallData);
      setItems(menuData);

      setForm((current) => ({
        ...current,
        stall_id: current.stall_id || String(stallData[0]?.id ?? ""),
      }));
    } catch (err) {
      setError(err.message || "Could not connect to the backend.");
    } finally {
      setLoading(false);
    }
  }


  useEffect(() => {
    if (token) {
        loadData();
        loadOrders(token);
    }
  }, [token]);

  async function addItem(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setMessage("");

    try {
      const response = await fetch(`${API}/api/admin/menu`, {
        method: "POST",
        headers: { "Content-Type": "application/json" ,Authorization: `Bearer ${token}`,},
        body: JSON.stringify({
          ...form,
          name: form.name.trim(),
          category: form.category.trim(),
          description: form.description.trim(),
          stall_id: Number(form.stall_id),
          price: Number(form.price),
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.detail || "Could not add the dish.");
      }

      setMessage(`${data.name} was added successfully.`);
      setForm({
        ...emptyForm,
        stall_id: form.stall_id,
      });
      await loadData();
    } catch (err) {
      setError(err.message || "Could not add the dish.");
    } finally {
      setSaving(false);
    }
  }
  async function loadOrders(authToken = token) {
    setOrdersLoading(true);

    try {
        const response = await fetch(`${API}/api/admin/orders`, {
          headers: {
            Authorization: `Bearer ${authToken}`,
          },
        });

        const data = await response.json();

        if (!response.ok) {
          throw new Error(data.detail || "Could not load orders.");
        }

        setOrders(data);
     } catch (err) {
        setError(err.message || "Could not load customer orders.");
     } finally {
        setOrdersLoading(false);
     }
    }

  async function addStall(event) {
    event.preventDefault();
    setStallSaving(true);
    setError("");
    setMessage("");

    try {
      const response = await fetch(`${API}/api/admin/stalls`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          name: stallForm.name.trim(),
          type: stallForm.type.trim(),
          time: stallForm.time.trim(),
          emoji: stallForm.emoji.trim(),
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.detail || "Could not create the stall.");
      }

      setMessage(`${data.name} was added successfully.`);
      setStallForm(emptyStallForm);
      await loadData();
    } catch (err) {
      setError(err.message || "Could not create the stall.");
    } finally {
      setStallSaving(false);
    }
  }

  function startEditingStall(stall) {
    setStallEditingId(stall.id);
    setStallEditForm({
      name: stall.name,
      type: stall.type,
      time: stall.time,
      emoji: stall.emoji,
    });
    setError("");
    setMessage("");
  }

  async function saveStall(stallId) {
    setStallSaving(true);
    setError("");
    setMessage("");

    try {
      const response = await fetch(`${API}/api/admin/stalls/${stallId}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          name: stallEditForm.name.trim(),
          type: stallEditForm.type.trim(),
          time: stallEditForm.time.trim(),
          emoji: stallEditForm.emoji.trim(),
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.detail || "Could not update the stall.");
      }

      setStallEditingId(null);
      setMessage(`${data.name} was updated successfully.`);
      await loadData();
    } catch (err) {
      setError(err.message || "Could not update the stall.");
    } finally {
      setStallSaving(false);
    }
  }

  async function toggleStall(stall) {
    const nextActive = !stall.isActive;
    setError("");
    setMessage("");

    try {
      const response = await fetch(`${API}/api/admin/stalls/${stall.id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ is_active: nextActive }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.detail || "Could not change stall status.");
      }

      setMessage(`${data.name} is now ${nextActive ? "open" : "closed"}.`);
      await loadData();
    } catch (err) {
      setError(err.message || "Could not change stall status.");
    }
  }

  function startEditing(item) {
    setEditingId(item.id);
    setEditForm({
      name: item.name,
      category: item.category,
      price: String(item.price),
      emoji: item.emoji,
      description: item.description,
    });
    setError("");
    setMessage("");
  }

  async function saveItem(itemId) {
    setSaving(true);
    setError("");
    setMessage("");

    try {
      const response = await fetch(`${API}/api/admin/menu/${itemId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}`, },
        body: JSON.stringify({
          ...editForm,
          name: editForm.name.trim(),
          category: editForm.category.trim(),
          description: editForm.description.trim(),
          price: Number(editForm.price),
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.detail || "Could not update the dish.");
      }

      setEditingId(null);
      setMessage(`${data.name} was updated successfully.`);
      await loadData();
    } catch (err) {
      setError(err.message || "Could not update the dish.");
    } finally {
      setSaving(false);
    }
  }

  async function toggleAvailability(item) {
    setError("");
    setMessage("");

    try {
      const response = await fetch(`${API}/api/admin/menu/${item.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}`, },
        body: JSON.stringify({ is_available: !item.isAvailable }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.detail || "Could not update availability.");
      }

      setMessage(`${data.name} is now ${data.isAvailable ? "available" : "unavailable"}.`);
      await loadData();
    } catch (err) {
      setError(err.message || "Could not update availability.");
    }
  }

  async function deleteItem(item) {
    const confirmed = window.confirm(
      `Delete "${item.name}" permanently?`
    );

    if (!confirmed) return;

    setError("");
    setMessage("");

    try {
      const response = await fetch(
        `${API}/api/admin/menu/${item.id}`,
        {
          method: "DELETE",
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.detail || "Could not delete the dish.");
      }

      setMessage(data.message || `${item.name} deleted successfully.`);
      await loadData();
    } catch (err) {
      setError(err.message || "Could not delete the dish.");
    }
  }


  const visibleItems = items.filter((item) => {
    const matchesSearch =
      `${item.name} ${item.category} ${item.description}`
        .toLowerCase()
        .includes(search.toLowerCase());

    const matchesStall =
      filterStall === "All" || item.stallId === Number(filterStall);

    return matchesSearch && matchesStall;
  });

  const availableCount = items.filter((item) => item.isAvailable).length;

  if (!token) {
    return (
        <div className="admin-page">
        <main className="admin-main">
            <section className="admin-card">
            <h1>FoodieHub Admin Login</h1>
            <p>Sign in to manage the menu and customer orders.</p>

            {error && (
                <div className="admin-alert admin-alert-error">
                {error}
                </div>
            )}

            <form className="admin-form" onSubmit={handleLogin}>
                <label>
                Username
                <input
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    autoComplete="username"
                    required
                />
                </label>

                <label>
                Password
                <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoComplete="current-password"
                    required
                />
                </label>

                <button
                className="admin-primary-button"
                type="submit"
                disabled={loginLoading}
                >
                {loginLoading ? "Signing in..." : "Login"}
                </button>

                <button type="button" onClick={onBack}>
                Back to customer website
                </button>
            </form>
            </section>
        </main>
        </div>
    );
  }

  return (
    <div className="admin-page">
      <header className="admin-header">
        <a className="admin-brand" href="#" onClick={(event) => {
          event.preventDefault();
          onBack();
        }}>
          🍽️ Foodie<span>Hub</span>
        </a>

        <button className="admin-back-button" onClick={onBack}>
          ← Customer website
        </button>
      </header>

      <main className="admin-main">
        <div className="admin-title-row">
          <div>
            <span className="admin-eyebrow">FOOD COURT CONTROL PANEL</span>
            <h1>Menu management</h1>
            <p>Manage your stalls, dishes, prices and availability.</p>
          </div>
          <button className="admin-refresh" onClick={loadData}>
            ↻ Refresh
          </button>
        </div>

        <div className="admin-stats">
          <div className="admin-stat">
            <span>Total stalls</span>
            <strong>{stalls.length}</strong>
          </div>
          <div className="admin-stat">
            <span>Total dishes</span>
            <strong>{items.length}</strong>
          </div>
          <div className="admin-stat">
            <span>Available dishes</span>
            <strong>{availableCount}</strong>
          </div>
        </div>

        <section className="admin-card">
          <div className="admin-section-heading">
            <div>
              <h2>Stall management</h2>
              <p>Add stalls, update their details, and control whether customers can order from them.</p>
            </div>
          </div>

          <form className="admin-form" onSubmit={addStall}>
            <label>
              Stall name
              <input
                required
                maxLength={100}
                value={stallForm.name}
                onChange={(e) => setStallForm({ ...stallForm, name: e.target.value })}
                placeholder="e.g. Tiffin Center"
              />
            </label>

            <label>
              Stall type
              <input
                required
                maxLength={80}
                value={stallForm.type}
                onChange={(e) => setStallForm({ ...stallForm, type: e.target.value })}
                placeholder="e.g. South Indian"
              />
            </label>

            <label>
              Preparation time
              <input
                maxLength={30}
                value={stallForm.time}
                onChange={(e) => setStallForm({ ...stallForm, time: e.target.value })}
                placeholder="15–20 min"
              />
            </label>

            <label>
              Emoji
              <input
                maxLength={10}
                value={stallForm.emoji}
                onChange={(e) => setStallForm({ ...stallForm, emoji: e.target.value })}
              />
            </label>

            <button className="admin-primary-button" type="submit" disabled={stallSaving}>
              {stallSaving ? "Saving..." : "+ Add stall"}
            </button>
          </form>

          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Stall</th>
                  <th>Type</th>
                  <th>Preparation time</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {stalls.map((stall) => {
                  const editingStall = stallEditingId === stall.id;
                  return (
                    <tr key={stall.id}>
                      <td>
                        {editingStall ? (
                          <input
                            aria-label="Stall name"
                            value={stallEditForm.name}
                            onChange={(e) => setStallEditForm({ ...stallEditForm, name: e.target.value })}
                          />
                        ) : (
                          <strong>{stall.emoji} {stall.name}</strong>
                        )}
                      </td>
                      <td>
                        {editingStall ? (
                          <input
                            aria-label="Stall type"
                            value={stallEditForm.type}
                            onChange={(e) => setStallEditForm({ ...stallEditForm, type: e.target.value })}
                          />
                        ) : stall.type}
                      </td>
                      <td>
                        {editingStall ? (
                          <input
                            aria-label="Preparation time"
                            value={stallEditForm.time}
                            onChange={(e) => setStallEditForm({ ...stallEditForm, time: e.target.value })}
                          />
                        ) : stall.time}
                      </td>
                      <td>
                        <span className={`admin-status ${stall.isActive ? "is-available" : "is-unavailable"}`}>
                          {stall.isActive ? "Open" : "Closed"}
                        </span>
                      </td>
                      <td>
                        <div className="admin-actions">
                          {editingStall ? (
                            <>
                              <button type="button" disabled={stallSaving} onClick={() => saveStall(stall.id)}>Save</button>
                              <button type="button" disabled={stallSaving} onClick={() => setStallEditingId(null)}>Cancel</button>
                            </>
                          ) : (
                            <>
                              <button type="button" onClick={() => startEditingStall(stall)}>Edit</button>
                              <button type="button" onClick={() => toggleStall(stall)}>
                                {stall.isActive ? "Close stall" : "Reopen stall"}
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {stalls.length === 0 && (
                  <tr>
                    <td colSpan="5">No stalls found.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        {error && <div className="admin-alert admin-alert-error">{error}</div>}
        {message && <div className="admin-alert admin-alert-success">{message}</div>}

        <section className="admin-card">
            <div className="admin-section-heading">
                <div>
                <h2>Customer Orders</h2>
                <p>View incoming orders and update their progress.</p>
                </div>

                <button
                className="admin-refresh"
                onClick={() => loadOrders()}
                disabled={ordersLoading}
                >
                {ordersLoading ? "Loading..." : "Refresh Orders"}
                </button>
            </div>

            {ordersLoading ? (
                <p className="admin-empty">Loading orders...</p>
            ) : orders.length === 0 ? (
                <p className="admin-empty">No customer orders yet.</p>
            ) : (
                <div className="admin-table-wrap">
                <table className="admin-table">
                    <thead>
                    <tr>
                        <th>Order</th>
                        <th>Customer</th>
                        <th>Items</th>
                        <th>Stall</th>
                        <th>Total</th>
                        <th>Payment</th>
                        <th>Status</th>
                        <th>Update</th>
                    </tr>
                    </thead>

                    <tbody>
                    {orders.map((order) => (
                        <tr key={order.order_id}>
                        <td>#{order.order_id}</td>
                        <td>
                            {order.customer_name}
                            <br />
                            <small>Table: {order.table_number || "N/A"}</small>
                            <br />
                            <small>
                            {new Date(order.created_at).toLocaleString()}
                            </small>
                        </td>
                        <td>
                            {order.items.map((item, index) => (
                            <div key={`${order.order_id}-${index}`}>
                                {item.name} × {item.quantity}
                            </div>
                            ))}
                        </td>
                        <td>{order.stall_name}</td>
                        <td>₹{order.subtotal}</td>
                        <td>
                            {order.payment_method}
                            <br />
                            {order.payment_status}
                        </td>
                        <td>{order.status.replaceAll("_", " ")}</td>
                        <td>
                            <select
                            value={order.status}
                            onChange={async (event) => {
                                const newStatus = event.target.value;
                                setError("");
                                setMessage("");

                                try {
                                const response = await fetch(
                                    `${API}/api/admin/orders/${order.order_id}`,
                                    {
                                    method: "PATCH",
                                    headers: {
                                        "Content-Type": "application/json",
                                        Authorization: `Bearer ${token}`,
                                    },
                                    body: JSON.stringify({ status: newStatus }),
                                    }
                                );

                                const data = await response.json();

                                if (!response.ok) {
                                    throw new Error(
                                    data.detail || "Could not update order."
                                    );
                                }

                                setMessage(
                                    `Order #${order.order_id} updated successfully.`
                                );

                                await loadOrders();
                                } catch (err) {
                                setError(err.message || "Could not update order.");
                                }
                            }}
                            >
                            {[
                                "pending",
                                "preparing",
                                "ready",
                                "completed",
                                "cancelled",
                            ].map((status) => (
                                <option key={status} value={status}>
                                {status.replaceAll("_", " ")}
                                </option>
                            ))}
                            </select>
                        </td>
                        </tr>
                    ))}
                    </tbody>
                </table>
                </div>
            )}
            </section>

        <section className="admin-card">
          <div className="admin-section-heading">
            <div>
              <h2>Add a new dish</h2>
              <p>Choose a stall and enter the food details.</p>
            </div>
          </div>

          <form className="admin-form" onSubmit={addItem}>
            <label>
              Dish name
              <input
                required
                maxLength={100}
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="e.g. Paneer Roll"
              />
            </label>

            <label>
              Food stall
              <select
                required
                value={form.stall_id}
                onChange={(e) => setForm({ ...form, stall_id: e.target.value })}
              >
                <option value="" disabled>Select a stall</option>
                {stalls.map((stall) => (
                  <option key={stall.id} value={stall.id}>{stall.name}</option>
                ))}
              </select>
            </label>

            <label>
              Category
              <select
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
              >
                {["South Indian", "Rice", "Fast Food", "Pizza", "Desserts", "Drinks", "Other"].map((category) => (
                  <option key={category} value={category}>{category}</option>
                ))}
              </select>
            </label>

            <label>
              Price (₹)
              <input
                required
                type="number"
                min="0"
                step="1"
                value={form.price}
                onChange={(e) => setForm({ ...form, price: e.target.value })}
                placeholder="100"
              />
            </label>

            <label>
              Emoji
              <input
                value={form.emoji}
                maxLength={10}
                onChange={(e) => setForm({ ...form, emoji: e.target.value })}
              />
            </label>

            <label className="admin-description-field">
              Description
              <input
                maxLength={250}
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                placeholder="Describe the dish"
              />
            </label>

            <button className="admin-primary-button" type="submit" disabled={saving || !stalls.length}>
              {saving ? "Saving..." : "+ Add dish"}
            </button>
          </form>
        </section>

        <section className="admin-card">
          <div className="admin-section-heading">
            <div>
              <h2>All menu items</h2>
              <p>Edit dishes and control their availability.</p>
            </div>
          </div>

          <div className="admin-toolbar">
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search menu..."
              aria-label="Search menu items"
            />
            <select
              value={filterStall}
              onChange={(e) => setFilterStall(e.target.value)}
              aria-label="Filter by stall"
            >
              <option value="All">All stalls</option>
              {stalls.map((stall) => (
                <option key={stall.id} value={stall.id}>{stall.name}</option>
              ))}
            </select>
          </div>

          {loading ? (
            <p className="admin-empty">Loading menu...</p>
          ) : visibleItems.length === 0 ? (
            <p className="admin-empty">No menu items found.</p>
          ) : (
            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Dish</th>
                    <th>Stall</th>
                    <th>Price</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleItems.map((item) => {
                    const stall = stalls.find((entry) => entry.id === item.stallId);
                    const editing = editingId === item.id;

                    return (
                      <tr key={item.id}>
                        <td>
                          {editing ? (
                            <div className="admin-edit-fields">
                              <input
                                aria-label="Dish name"
                                value={editForm.name}
                                onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                              />
                              <input
                                aria-label="Category"
                                value={editForm.category}
                                onChange={(e) => setEditForm({ ...editForm, category: e.target.value })}
                              />
                              <input
                                aria-label="Description"
                                value={editForm.description}
                                onChange={(e) => setEditForm({ ...editForm, description: e.target.value })}
                              />
                              <input
                                aria-label="Emoji"
                                value={editForm.emoji}
                                onChange={(e) => setEditForm({ ...editForm, emoji: e.target.value })}
                              />
                            </div>
                          ) : (
                            <div className="admin-dish-cell">
                              <span className="admin-dish-emoji">{item.emoji}</span>
                              <div>
                                <strong>{item.name}</strong>
                                <small>{item.category}</small>
                              </div>
                            </div>
                          )}
                        </td>
                        <td>{stall?.name ?? "Unknown stall"}</td>
                        <td>
                          {editing ? (
                            <input
                              className="admin-price-input"
                              aria-label="Price in rupees"
                              type="number"
                              min="0"
                              step="1"
                              value={editForm.price}
                              onChange={(e) => setEditForm({ ...editForm, price: e.target.value })}
                            />
                          ) : (
                            <strong>₹{item.price}</strong>
                          )}
                        </td>
                        <td>
                          <span className={`admin-status ${item.isAvailable ? "is-available" : "is-unavailable"}`}>
                            {item.isAvailable ? "Available" : "Unavailable"}
                          </span>
                        </td>
                        <td>
                          <div className="admin-actions">
                            {editing ? (
                                <>
                                <button type="button" disabled={saving} onClick={() => saveItem(item.id)}>Save</button>
                                <button type="button" disabled={saving} onClick={() => setEditingId(null)}>Cancel</button>
                                </>
                            ) : (
                                <>
                                <button type="button" onClick={() => startEditing(item)}> Edit </button>
                                <button type="button" onClick={() => toggleAvailability(item)}> {item.isAvailable ? "Disable" : "Enable"}</button>
                                <button type="button" onClick={() => deleteItem(item)}> Delete </button>
                                </>
                            )}
                            </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}

export default Admin;
