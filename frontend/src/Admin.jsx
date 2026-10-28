
import { useEffect, useState } from "react";
import "./Admin.css";

const API = "http://127.0.0.1:8000";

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

  async function loadData() {
    setLoading(true);
    setError("");

    try {
      const [stallResponse, menuResponse] = await Promise.all([
        fetch(`${API}/api/stalls`),
        fetch(`${API}/api/admin/menu`),
      ]);

      if (!stallResponse.ok || !menuResponse.ok) {
        throw new Error("Unable to load stalls or menu items.");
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
    loadData();
  }, []);

  async function addItem(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setMessage("");

    try {
      const response = await fetch(`${API}/api/admin/menu`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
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
        headers: { "Content-Type": "application/json" },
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
        headers: { "Content-Type": "application/json" },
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

        {error && <div className="admin-alert admin-alert-error">{error}</div>}
        {message && <div className="admin-alert admin-alert-success">{message}</div>}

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
                                <button disabled={saving} onClick={() => saveItem(item.id)}>Save</button>
                                <button disabled={saving} onClick={() => setEditingId(null)}>Cancel</button>
                              </>
                            ) : (
                              <>
                                <button onClick={() => startEditing(item)}>Edit</button>
                                <button onClick={() => toggleAvailability(item)}>
                                  {item.isAvailable ? "Disable" : "Enable"}
                                </button>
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
