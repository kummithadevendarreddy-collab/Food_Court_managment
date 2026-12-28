import os
import base64
import hashlib
import hmac
import time

from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
import razorpay
from dotenv import load_dotenv
from contextlib import asynccontextmanager
from pathlib import Path
from datetime import datetime, timezone
from pydantic import BaseModel, Field
from fastapi import Depends, FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import Boolean, Float, ForeignKey, Integer, String, create_engine, select
from sqlalchemy.orm import DeclarativeBase, Mapped, Session, mapped_column, relationship, sessionmaker

load_dotenv()

RAZORPAY_KEY_ID = os.getenv("RAZORPAY_KEY_ID")
RAZORPAY_KEY_SECRET = os.getenv("RAZORPAY_KEY_SECRET")


def get_razorpay_client():
    if not RAZORPAY_KEY_ID or not RAZORPAY_KEY_SECRET:
        raise HTTPException(
            status_code=503,
            detail="Razorpay test keys are not configured."
        )

    return razorpay.Client(
        auth=(RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET)
    )


# ---------- DATABASE CONFIGURATION ----------

DATABASE_URL = f"sqlite:///{Path(__file__).with_name('foodcourt.db').as_posix()}"

engine = create_engine(
    DATABASE_URL,
    connect_args={"check_same_thread": False},
)

SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)


class Base(DeclarativeBase):
    pass


# ---------- DATABASE MODELS ----------

class Stall(Base):
    __tablename__ = "stalls"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    name: Mapped[str] = mapped_column(String(100), unique=True, nullable=False)
    type: Mapped[str] = mapped_column(String(80), nullable=False)
    rating: Mapped[float] = mapped_column(Float, default=4.5)
    time: Mapped[str] = mapped_column(String(30), default="15–20 min")
    emoji: Mapped[str] = mapped_column(String(10), default="🍽️")
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)

    menu_items: Mapped[list["MenuItem"]] = relationship(
        back_populates="stall",
        cascade="all, delete-orphan",
    )


class MenuItem(Base):
    __tablename__ = "menu_items"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    name: Mapped[str] = mapped_column(String(100), nullable=False)
    stall_id: Mapped[int] = mapped_column(
        ForeignKey("stalls.id"), nullable=False
    )
    category: Mapped[str] = mapped_column(String(60), nullable=False)
    price: Mapped[int] = mapped_column(Integer, nullable=False)
    emoji: Mapped[str] = mapped_column(String(10), default="🍽️")
    description: Mapped[str] = mapped_column(String(250), default="")
    is_available: Mapped[bool] = mapped_column(Boolean, default=True)

    stall: Mapped[Stall] = relationship(back_populates="menu_items")


# ---------- ADMIN REQUEST SCHEMAS ----------

class MenuItemCreate(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    stall_id: int = Field(gt=0)
    category: str = Field(min_length=1, max_length=60)
    price: int = Field(ge=0)
    emoji: str = Field(default="🍽️", max_length=10)
    description: str = Field(default="", max_length=250)
    is_available: bool = True


class MenuItemUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=100)
    category: str | None = Field(default=None, min_length=1, max_length=60)
    price: int | None = Field(default=None, ge=0)
    emoji: str | None = Field(default=None, max_length=10)
    description: str | None = Field(default=None, max_length=250)
    is_available: bool | None = None

class StallCreate(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    type: str = Field(min_length=1, max_length=80)
    time: str = Field(default="15–20 min", max_length=30)
    emoji: str = Field(default="🍽️", max_length=10)


class StallUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=100)
    type: str | None = Field(default=None, min_length=1, max_length=80)
    time: str | None = Field(default=None, max_length=30)
    emoji: str | None = Field(default=None, max_length=10)
    is_active: bool | None = None    


# ---------- CHECKOUT AND ORDER MODELS ----------

class Checkout(Base):
    __tablename__ = "checkouts"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    customer_name: Mapped[str] = mapped_column(String(100), nullable=False)
    table_number: Mapped[str | None] = mapped_column(String(30), nullable=True)
    total_amount: Mapped[int] = mapped_column(Integer, nullable=False)
    payment_method: Mapped[str] = mapped_column(String(20), nullable=False)
    payment_status: Mapped[str] = mapped_column(
        String(30), default="pending", nullable=False
    )
    created_at: Mapped[str] = mapped_column(
        String(40),
        default=lambda: datetime.now(timezone.utc).isoformat(),
        nullable=False,
    )


class Order(Base):
    __tablename__ = "orders"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    checkout_id: Mapped[int] = mapped_column(
        ForeignKey("checkouts.id"), nullable=False, index=True
    )
    stall_id: Mapped[int] = mapped_column(
        ForeignKey("stalls.id"), nullable=False
    )
    subtotal: Mapped[int] = mapped_column(Integer, nullable=False)
    status: Mapped[str] = mapped_column(
        String(30), default="pending", nullable=False
    )


class OrderItem(Base):
    __tablename__ = "order_items"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    order_id: Mapped[int] = mapped_column(
        ForeignKey("orders.id"), nullable=False, index=True
    )
    menu_item_id: Mapped[int] = mapped_column(
        ForeignKey("menu_items.id"), nullable=False
    )
    item_name: Mapped[str] = mapped_column(String(100), nullable=False)
    unit_price: Mapped[int] = mapped_column(Integer, nullable=False)
    quantity: Mapped[int] = mapped_column(Integer, nullable=False)
    line_total: Mapped[int] = mapped_column(Integer, nullable=False)


class Payment(Base):
    __tablename__ = "payments"

    id: Mapped[int] = mapped_column(
        Integer, primary_key=True, index=True
    )
    checkout_id: Mapped[int] = mapped_column(
        ForeignKey("checkouts.id"), nullable=False, index=True
    )
    method: Mapped[str] = mapped_column(String(20), nullable=False)
    amount: Mapped[int] = mapped_column(Integer, nullable=False)
    status: Mapped[str] = mapped_column(
        String(30), default="pending", nullable=False
    )
    transaction_reference: Mapped[str | None] = mapped_column(
        String(150), nullable=True
    )
    created_at: Mapped[str] = mapped_column(
        String(40),
        default=lambda: datetime.now(timezone.utc).isoformat(),
        nullable=False
    )
    razorpay_order_id: Mapped[str | None] = mapped_column(
        String(100),
        nullable=True,
        unique=True
    )


# ---------- CHECKOUT REQUEST SCHEMAS ----------

class CheckoutItemInput(BaseModel):
    menu_item_id: int = Field(gt=0)
    quantity: int = Field(gt=0, le=50)


class CheckoutCreate(BaseModel):
    customer_name: str = Field(min_length=2, max_length=100)
    table_number: str | None = Field(default=None, max_length=30)
    payment_method: str = Field(pattern="^(counter|online)$")
    items: list[CheckoutItemInput] = Field(min_length=1, max_length=100)


# ---------- INITIAL SAMPLE DATA ----------

def seed_database():
    with SessionLocal() as db:
        existing_stall = db.scalar(select(Stall.id).limit(1))
        if existing_stall is not None:
            return

        stall_data = [
            {
                "name": "Spice Junction",
                "type": "South Indian",
                "rating": 4.6,
                "time": "15–20 min",
                "emoji": "🍛",
            },
            {
                "name": "Burger House",
                "type": "Fast Food",
                "rating": 4.4,
                "time": "10–15 min",
                "emoji": "🍔",
            },
            {
                "name": "Pizza Corner",
                "type": "Italian",
                "rating": 4.5,
                "time": "20–25 min",
                "emoji": "🍕",
            },
            {
                "name": "Sweet Treats",
                "type": "Desserts",
                "rating": 4.7,
                "time": "5–10 min",
                "emoji": "🍰",
            },
        ]

        stalls_by_name = {}
        for data in stall_data:
            stall = Stall(**data)
            db.add(stall)
            stalls_by_name[data["name"]] = stall

        db.flush()

        food_data = [
            ("Masala Dosa", "Spice Junction", "South Indian", 90, "🥞", "Crispy dosa with potato masala"),
            ("Idli Sambar", "Spice Junction", "South Indian", 60, "🥘", "Soft idlis with fresh sambar"),
            ("Veg Biryani", "Spice Junction", "Rice", 140, "🍚", "Aromatic rice with vegetables"),
            ("Classic Burger", "Burger House", "Fast Food", 120, "🍔", "Crispy patty with fresh vegetables"),
            ("French Fries", "Burger House", "Fast Food", 80, "🍟", "Golden and crispy fries"),
            ("Margherita Pizza", "Pizza Corner", "Pizza", 180, "🍕", "Cheese, basil and tomato"),
            ("Chocolate Cake", "Sweet Treats", "Desserts", 110, "🍰", "Rich chocolate layered cake"),
            ("Cold Coffee", "Sweet Treats", "Drinks", 90, "🥤", "Chilled creamy coffee"),
        ]

        for name, stall_name, category, price, emoji, description in food_data:
            db.add(
                MenuItem(
                    name=name,
                    stall_id=stalls_by_name[stall_name].id,
                    category=category,
                    price=price,
                    emoji=emoji,
                    description=description,
                )
            )

        db.commit()


# ---------- APPLICATION STARTUP ----------

@asynccontextmanager
async def lifespan(app: FastAPI):
    Base.metadata.create_all(bind=engine)
    seed_database()
    yield


app = FastAPI(
    title="Food Court Management API",
    description="Stalls and menu API for FoodieHub",
    version="1.0.0",
    lifespan=lifespan,
)


app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

def get_db():
    with SessionLocal() as db:
        yield db

# ---------- ADMIN AUTHENTICATION ----------

ADMIN_USERNAME = os.getenv("ADMIN_USERNAME")
ADMIN_PASSWORD = os.getenv("ADMIN_PASSWORD")
ADMIN_TOKEN_SECRET = os.getenv("ADMIN_TOKEN_SECRET")

security = HTTPBearer(auto_error=False)


class AdminLogin(BaseModel):
    username: str = Field(min_length=1, max_length=100)
    password: str = Field(min_length=1, max_length=200)


def create_admin_token(username: str) -> str:
    expires_at = int(time.time()) + 8 * 60 * 60
    payload = f"{username}|{expires_at}".encode()
    encoded = base64.urlsafe_b64encode(payload).decode().rstrip("=")

    signature = hmac.new(
        ADMIN_TOKEN_SECRET.encode(),
        encoded.encode(),
        hashlib.sha256,
    ).hexdigest()

    return f"{encoded}.{signature}"


def require_admin(
    credentials: HTTPAuthorizationCredentials | None = Depends(security),
):
    if not ADMIN_TOKEN_SECRET:
        raise HTTPException(
            status_code=503,
            detail="Admin authentication is not configured.",
        )

    if credentials is None:
        raise HTTPException(
            status_code=401,
            detail="Please log in as admin.",
        )

    try:
        encoded, supplied_signature = credentials.credentials.split(".", 1)

        expected_signature = hmac.new(
            ADMIN_TOKEN_SECRET.encode(),
            encoded.encode(),
            hashlib.sha256,
        ).hexdigest()

        if not hmac.compare_digest(
            supplied_signature, expected_signature
        ):
            raise ValueError("Invalid token signature")

        payload = base64.urlsafe_b64decode(
            encoded + "=" * (-len(encoded) % 4)
        ).decode()

        username, expires_at = payload.rsplit("|", 1)

        if int(expires_at) <= int(time.time()):
            raise ValueError("Token expired")

        if not ADMIN_USERNAME or username != ADMIN_USERNAME:
            raise ValueError("Invalid admin")

        return username

    except (ValueError, TypeError, UnicodeDecodeError):
        raise HTTPException(
            status_code=401,
            detail="Invalid or expired admin token.",
        )


@app.post("/api/admin/login")
def admin_login(data: AdminLogin):
    if not ADMIN_USERNAME or not ADMIN_PASSWORD or not ADMIN_TOKEN_SECRET:
        raise HTTPException(
            status_code=503,
            detail="Admin credentials are not configured.",
        )

    valid_username = hmac.compare_digest(
        data.username, ADMIN_USERNAME
    )
    valid_password = hmac.compare_digest(
        data.password, ADMIN_PASSWORD
    )

    if not (valid_username and valid_password):
        raise HTTPException(
            status_code=401,
            detail="Incorrect username or password.",
        )

    return {
        "access_token": create_admin_token(ADMIN_USERNAME),
        "token_type": "bearer",
        "expires_in": 28800,
    }

# ---------- ADMIN STALL MANAGEMENT ----------

def serialize_admin_stall(stall: Stall):
    return {
        "id": stall.id,
        "name": stall.name,
        "type": stall.type,
        "rating": stall.rating,
        "time": stall.time,
        "emoji": stall.emoji,
        "isActive": stall.is_active,
    }


@app.get("/api/admin/stalls")
def admin_get_stalls(
    db: Session = Depends(get_db),
    admin: str = Depends(require_admin),
):
    stalls = db.scalars(
        select(Stall).order_by(Stall.id)
    ).all()

    return [serialize_admin_stall(stall) for stall in stalls]


@app.post("/api/admin/stalls", status_code=201)
def admin_create_stall(
    data: StallCreate,
    db: Session = Depends(get_db),
    admin: str = Depends(require_admin),
):
    name = data.name.strip()
    stall_type = data.type.strip()

    if not name or not stall_type:
        raise HTTPException(
            status_code=422,
            detail="Stall name and type cannot be empty.",
        )

    existing = db.scalar(
        select(Stall).where(Stall.name == name)
    )

    if existing:
        raise HTTPException(
            status_code=409,
            detail="A stall with this name already exists.",
        )

    stall = Stall(
        name=name,
        type=stall_type,
        time=data.time.strip(),
        emoji=data.emoji,
        is_active=True,
    )

    db.add(stall)
    db.commit()
    db.refresh(stall)

    return serialize_admin_stall(stall)


@app.patch("/api/admin/stalls/{stall_id}")
def admin_update_stall(
    stall_id: int,
    data: StallUpdate,
    db: Session = Depends(get_db),
    admin: str = Depends(require_admin),
):
    stall = db.get(Stall, stall_id)

    if stall is None:
        raise HTTPException(
            status_code=404,
            detail="Stall not found.",
        )

    updates = data.model_dump(exclude_unset=True)

    if "name" in updates and updates["name"] is not None:
        name = updates["name"].strip()

        if not name:
            raise HTTPException(
                status_code=422,
                detail="Stall name cannot be empty.",
            )

        duplicate = db.scalar(
            select(Stall).where(
                Stall.name == name,
                Stall.id != stall_id,
            )
        )

        if duplicate:
            raise HTTPException(
                status_code=409,
                detail="A stall with this name already exists.",
            )

        updates["name"] = name

    if "type" in updates and updates["type"] is not None:
        updates["type"] = updates["type"].strip()

        if not updates["type"]:
            raise HTTPException(
                status_code=422,
                detail="Stall type cannot be empty.",
            )

    if "time" in updates and updates["time"] is not None:
        updates["time"] = updates["time"].strip()

    for field, value in updates.items():
        setattr(stall, field, value)

    db.commit()
    db.refresh(stall)

    return serialize_admin_stall(stall)

@app.get("/api/admin/menu")
def admin_get_menu(
    db: Session = Depends(get_db),
    admin: str = Depends(require_admin),
):
    items = db.scalars(
        select(MenuItem).order_by(MenuItem.id)
    ).all()

    return [serialize_menu_item(item) for item in items]


@app.post("/api/admin/menu", status_code=201)
def admin_create_menu_item(
    data: MenuItemCreate,
    db: Session = Depends(get_db),
    admin: str = Depends(require_admin),
):
    stall = db.get(Stall, data.stall_id)

    if stall is None:
        raise HTTPException(status_code=404, detail="Stall not found")

    if not stall.is_active:
        raise HTTPException(status_code=400, detail="Stall is inactive")

    item = MenuItem(
        name=data.name.strip(),
        stall_id=data.stall_id,
        category=data.category.strip(),
        price=data.price,
        emoji=data.emoji,
        description=data.description.strip(),
        is_available=data.is_available,
    )

    db.add(item)
    db.commit()
    db.refresh(item)

    return serialize_menu_item(item)


@app.patch("/api/admin/menu/{item_id}")
def admin_update_menu_item(
    item_id: int,
    data: MenuItemUpdate,
    db: Session = Depends(get_db),
    admin: str = Depends(require_admin),
):
    item = db.get(MenuItem, item_id)

    if item is None:
        raise HTTPException(status_code=404, detail="Menu item not found")

    updates = data.model_dump(exclude_unset=True)

    for field, value in updates.items():
        if field in ("name", "category", "description") and value is not None:
            value = value.strip()

            if not value:
                raise HTTPException(
                    status_code=422,
                    detail=f"{field} cannot be empty",
                )

        setattr(item, field, value)

    db.commit()
    db.refresh(item)

    return serialize_menu_item(item)
     


# ---------- API ENDPOINTS ----------

@app.get("/")
def home():
    return {"message": "Food Court Management API is running!"}


@app.get("/api/health")
def health_check():
    return {"status": "healthy", "service": "foodcourt-backend"}


@app.get("/api/stalls")
def get_stalls(db: Session = Depends(get_db)):
    stalls = db.scalars(
        select(Stall)
        .where(Stall.is_active.is_(True))
        .order_by(Stall.id)
    ).all()

    return [
        {
            "id": stall.id,
            "name": stall.name,
            "type": stall.type,
            "rating": stall.rating,
            "time": stall.time,
            "emoji": stall.emoji,
        }
        for stall in stalls
    ]


@app.get("/api/menu")
def get_menu(
    stall_id: int | None = None,
    category: str | None = None,
    search: str | None = None,
    db: Session = Depends(get_db),
):
    query = (
        select(MenuItem)
        .join(Stall)
        .where(Stall.is_active.is_(True))
    )

    if stall_id is not None:
        query = query.where(MenuItem.stall_id == stall_id)

    if category and category.lower() != "all":
        query = query.where(MenuItem.category == category)

    if search:
        query = query.where(MenuItem.name.ilike(f"%{search}%"))

    items = db.scalars(query.order_by(MenuItem.id)).all()

    return [
        {
            "id": item.id,
            "name": item.name,
            "stallId": item.stall_id,
            "category": item.category,
            "price": item.price,
            "emoji": item.emoji,
            "description": item.description,
            "isAvailable": item.is_available,
        }
        for item in items
    ]


@app.get("/api/stalls/{stall_id}")
def get_stall(stall_id: int, db: Session = Depends(get_db)):
    stall = db.get(Stall, stall_id)

    if stall is None or not stall.is_active:
        raise HTTPException(status_code=404, detail="Stall not found")

    return {
        "id": stall.id,
        "name": stall.name,
        "type": stall.type,
        "rating": stall.rating,
        "time": stall.time,
        "emoji": stall.emoji,
    }


# ---------- ADMIN MENU MANAGEMENT ----------

def serialize_menu_item(item: MenuItem):
    return {
        "id": item.id,
        "name": item.name,
        "stallId": item.stall_id,
        "category": item.category,
        "price": item.price,
        "emoji": item.emoji,
        "description": item.description,
        "isAvailable": item.is_available,
    }
   


@app.get("/api/admin/menu")
def admin_get_menu(db: Session = Depends(get_db)):
    items = db.scalars(
        select(MenuItem).order_by(MenuItem.id)
    ).all()

    return [serialize_menu_item(item) for item in items]


@app.post("/api/admin/menu", status_code=201)
def admin_create_menu_item(
    data: MenuItemCreate,
    db: Session = Depends(get_db),
):
    stall = db.get(Stall, data.stall_id)

    if stall is None:
        raise HTTPException(status_code=404, detail="Stall not found")

    if not stall.is_active:
        raise HTTPException(status_code=400, detail="Stall is inactive")

    item = MenuItem(
        name=data.name.strip(),
        stall_id=data.stall_id,
        category=data.category.strip(),
        price=data.price,
        emoji=data.emoji,
        description=data.description.strip(),
        is_available=data.is_available,
    )

    db.add(item)
    db.commit()
    db.refresh(item)

    return serialize_menu_item(item)


@app.patch("/api/admin/menu/{item_id}")
def admin_update_menu_item(
    item_id: int,
    data: MenuItemUpdate,
    db: Session = Depends(get_db),
):
    item = db.get(MenuItem, item_id)

    if item is None:
        raise HTTPException(status_code=404, detail="Menu item not found")

    updates = data.model_dump(exclude_unset=True)

    for field, value in updates.items():
        if field in ("name", "category", "description") and value is not None:
            value = value.strip()

            if not value:
                raise HTTPException(
                    status_code=422,
                    detail=f"{field} cannot be empty",
                )

        setattr(item, field, value)

    db.commit()
    db.refresh(item)

    return serialize_menu_item(item)


@app.delete("/api/admin/menu/{item_id}")
def admin_delete_menu_item(
    item_id: int,
    db: Session = Depends(get_db),
    admin: str = Depends(require_admin),
):
    item = db.get(MenuItem, item_id)

    if item is None:
        raise HTTPException(
            status_code=404,
            detail="Menu item not found",
        )

    # Preserve menu items referenced by customer order history.
    existing_order = db.scalar(
        select(OrderItem).where(
            OrderItem.menu_item_id == item_id
        ).limit(1)
    )

    if existing_order is not None:
        raise HTTPException(
            status_code=409,
            detail=(
                "This dish has existing orders. "
                "Disable its availability instead of deleting it."
            ),
        )

    db.delete(item)
    db.commit()

    return {
        "message": f"{item.name} deleted successfully",
        "id": item_id,
    }


# ---------- CUSTOMER CHECKOUT API ----------

@app.post("/api/checkout", status_code=201)
def create_checkout(
    data: CheckoutCreate,
    db: Session = Depends(get_db),
):
    # Combine duplicate item IDs and validate quantities.
    quantities = {}

    for entry in data.items:
        quantities[entry.menu_item_id] = (
            quantities.get(entry.menu_item_id, 0) + entry.quantity
        )

    if any(quantity > 50 for quantity in quantities.values()):
        raise HTTPException(
            status_code=422,
            detail="Maximum quantity per dish is 50",
        )

    # Load the requested menu items from the database.
    menu_items = db.scalars(
        select(MenuItem).where(
            MenuItem.id.in_(list(quantities.keys()))
        )
    ).all()

    items_by_id = {item.id: item for item in menu_items}

    if len(items_by_id) != len(quantities):
        raise HTTPException(
            status_code=400,
            detail="One or more menu items do not exist",
        )

    # Validate availability and group items by stall.
    grouped_items = {}
    total_amount = 0

    for item_id, quantity in quantities.items():
        item = items_by_id[item_id]
        stall = db.get(Stall, item.stall_id)

        if not item.is_available:
            raise HTTPException(
                status_code=400,
                detail=f"{item.name} is currently unavailable",
            )

        if stall is None or not stall.is_active:
            raise HTTPException(
                status_code=400,
                detail=f"The stall for {item.name} is unavailable",
            )

        line_total = item.price * quantity
        total_amount += line_total

        grouped_items.setdefault(item.stall_id, []).append(
            {
                "item": item,
                "quantity": quantity,
                "line_total": line_total,
            }
        )

    # Create the checkout, payments and separate stall orders.
    try:
        checkout = Checkout(
            customer_name=data.customer_name.strip(),
            table_number=(
                data.table_number.strip()
                if data.table_number and data.table_number.strip()
                else None
            ),
            total_amount=total_amount,
            payment_method=data.payment_method,
            payment_status="pending",
        )

        db.add(checkout)
        db.flush()

        payment = Payment(
            checkout_id=checkout.id,
            method=data.payment_method,
            amount=total_amount,
            status="pending"
        )

        db.add(payment)
        db.flush()

        if data.payment_method == "online":
            try:
                client = get_razorpay_client()

                razorpay_order = client.order.create(data={
                    "amount": total_amount * 100,
                    "currency": "INR",
                    "receipt": f"checkout_{checkout.id}",
                    "notes": {
                        "checkout_id": str(checkout.id)
                    }
                })

                payment.razorpay_order_id = razorpay_order["id"]

            except HTTPException:
                raise
            except Exception as exc:
                print("Razorpay order creation failed:", repr(exc))
                raise HTTPException(
                    status_code=502,
                    detail="Could not create the Razorpay payment order."
                ) from exc

        created_orders = []

        for stall_id, entries in grouped_items.items():
            stall_subtotal = sum(
                entry["line_total"] for entry in entries
            )

            order = Order(
                checkout_id=checkout.id,
                stall_id=stall_id,
                subtotal=stall_subtotal,
                status=(
                    "pending_payment"
                    if data.payment_method == "online"
                    else "pending"
                ),
            )

            db.add(order)
            db.flush()

            for entry in entries:
                item = entry["item"]

                db.add(
                    OrderItem(
                        order_id=order.id,
                        menu_item_id=item.id,
                        item_name=item.name,
                        unit_price=item.price,
                        quantity=entry["quantity"],
                        line_total=entry["line_total"],
                    )
                )

            created_orders.append(
                {
                    "order_id": order.id,
                    "stall_id": stall_id,
                    "subtotal": stall_subtotal,
                    "status": order.status,
                }
            )

        db.commit()

        return {
            "checkout_id": checkout.id,
            "customer_name": checkout.customer_name,
            "total_amount": total_amount,
            "payment_method": checkout.payment_method,
            "payment_status": checkout.payment_status,
            "message": (
                "Checkout created. Complete payment through the "
                "payment gateway."
                if data.payment_method == "online"
                else "Order created. Please pay at the counter."
            ),
            "orders": created_orders,
            "razorpay": (
                {
                    "key_id": RAZORPAY_KEY_ID,
                    "order_id": payment.razorpay_order_id,
                    "amount": total_amount * 100,
                    "currency": "INR"
                }
                if data.payment_method == "online"
                else None
            ),
        }

    except Exception:
        db.rollback()
        raise

# ---------- ADMIN ORDER MANAGEMENT ----------

class OrderStatusUpdate(BaseModel):
    status: str = Field(
        pattern="^(pending|preparing|ready|completed|cancelled)$"
    )


@app.get("/api/admin/orders")
def admin_get_orders(
    db: Session = Depends(get_db),
    admin: str = Depends(require_admin),
):
    orders = db.scalars(
        select(Order).order_by(Order.id.desc())
    ).all()

    result = []

    for order in orders:
        checkout = db.get(Checkout, order.checkout_id)
        stall = db.get(Stall, order.stall_id)

        if checkout is None:
            continue

        items = db.scalars(
            select(OrderItem).where(OrderItem.order_id == order.id)
        ).all()

        result.append({
            "order_id": order.id,
            "checkout_id": checkout.id,
            "customer_name": checkout.customer_name,
            "table_number": checkout.table_number,
            "stall_id": order.stall_id,
            "stall_name": stall.name if stall else "Unknown stall",
            "items": [
                {
                    "name": item.item_name,
                    "quantity": item.quantity,
                    "unit_price": item.unit_price,
                    "line_total": item.line_total,
                }
                for item in items
            ],
            "subtotal": order.subtotal,
            "total_amount": checkout.total_amount,
            "payment_method": checkout.payment_method,
            "payment_status": checkout.payment_status,
            "status": order.status,
            "created_at": checkout.created_at,
        })

    return result


@app.patch("/api/admin/orders/{order_id}")
def admin_update_order_status(
    order_id: int,
    data: OrderStatusUpdate,
    db: Session = Depends(get_db),
    admin: str = Depends(require_admin),
):
    order = db.get(Order, order_id)

    if order is None:
        raise HTTPException(status_code=404, detail="Order not found")

    checkout = db.get(Checkout, order.checkout_id)

    if checkout is None:
        raise HTTPException(status_code=404, detail="Checkout not found")

    # Never allow unpaid online orders to enter food preparation.
    if data.status in ("preparing", "ready", "completed"):
        if (
            checkout.payment_method == "online"
            and checkout.payment_status != "paid"
        ):
            raise HTTPException(
                status_code=400,
                detail="Online payment must be verified before processing this order.",
            )

    order.status = data.status
    db.commit()
    db.refresh(order)

    return {
        "message": "Order status updated successfully",
        "order_id": order.id,
        "status": order.status,
    }


