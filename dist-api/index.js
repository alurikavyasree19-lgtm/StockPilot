// server/app.ts
import express from "express";
import helmet from "helmet";

// server/db.ts
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import Database from "better-sqlite3";
var isVercel = Boolean(process.env.VERCEL);
var dataRoot = isVercel ? path.join(os.tmpdir(), "stockpilot-data") : path.resolve(process.cwd(), "data");
var defaultDbPath = path.join(dataRoot, "stockpilot.db");
var dbPath = process.env.DATABASE_PATH ? path.resolve(process.env.DATABASE_PATH) : defaultDbPath;
fs.mkdirSync(path.dirname(dbPath), { recursive: true });
var uploadsDir = path.join(dataRoot, "uploads");
fs.mkdirSync(uploadsDir, { recursive: true });
var db = new Database(dbPath);
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");
db.pragma("busy_timeout = 5000");
function ensureColumn(table, column, definition) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all();
  if (!cols.some((c) => c.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}
function initSchema() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('admin', 'staff')),
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS products (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      sku TEXT NOT NULL UNIQUE,
      category TEXT NOT NULL,
      short_description TEXT NOT NULL DEFAULT '',
      description TEXT NOT NULL DEFAULT '',
      tags TEXT NOT NULL DEFAULT '[]',
      seo_keywords TEXT NOT NULL DEFAULT '[]',
      price_cents INTEGER NOT NULL CHECK(price_cents >= 0),
      low_stock_limit INTEGER NOT NULL DEFAULT 10 CHECK(low_stock_limit >= 0),
      image_url TEXT NOT NULL DEFAULT '',
      archived INTEGER NOT NULL DEFAULT 0,
      created_by INTEGER REFERENCES users(id),
      updated_by INTEGER REFERENCES users(id),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS variants (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      sku TEXT NOT NULL UNIQUE,
      price_cents INTEGER CHECK(price_cents IS NULL OR price_cents >= 0),
      stock INTEGER NOT NULL DEFAULT 0 CHECK(stock >= 0),
      archived INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_number TEXT NOT NULL UNIQUE,
      customer_name TEXT NOT NULL,
      customer_email TEXT NOT NULL DEFAULT '',
      customer_phone TEXT NOT NULL DEFAULT '',
      shipping_address TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL CHECK(status IN ('placed', 'packed', 'shipped', 'delivered', 'cancelled')),
      status_history TEXT NOT NULL DEFAULT '[]',
      total_cents INTEGER NOT NULL CHECK(total_cents >= 0),
      created_by INTEGER REFERENCES users(id),
      placed_at TEXT NOT NULL,
      packed_at TEXT,
      shipped_at TEXT,
      delivered_at TEXT,
      cancelled_at TEXT,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS order_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
      product_id INTEGER NOT NULL REFERENCES products(id),
      variant_id INTEGER NOT NULL REFERENCES variants(id),
      product_name TEXT NOT NULL,
      variant_name TEXT NOT NULL,
      sku TEXT NOT NULL,
      quantity INTEGER NOT NULL CHECK(quantity > 0),
      unit_price_cents INTEGER NOT NULL CHECK(unit_price_cents >= 0)
    );

    CREATE TABLE IF NOT EXISTS stock_movements (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      product_id INTEGER NOT NULL REFERENCES products(id),
      variant_id INTEGER NOT NULL REFERENCES variants(id),
      delta INTEGER NOT NULL,
      previous_stock INTEGER NOT NULL,
      new_stock INTEGER NOT NULL CHECK(new_stock >= 0),
      reason TEXT NOT NULL,
      note TEXT NOT NULL DEFAULT '',
      reference_order_id INTEGER REFERENCES orders(id),
      user_id INTEGER REFERENCES users(id),
      user_name TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER REFERENCES users(id),
      user_name TEXT NOT NULL,
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id INTEGER,
      details TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_variants_product ON variants(product_id);
    CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);
    CREATE INDEX IF NOT EXISTS idx_orders_placed ON orders(placed_at);
    CREATE INDEX IF NOT EXISTS idx_order_items_order ON order_items(order_id);
    CREATE INDEX IF NOT EXISTS idx_order_items_product ON order_items(product_id);
    CREATE INDEX IF NOT EXISTS idx_stock_movements_created ON stock_movements(created_at);
    CREATE INDEX IF NOT EXISTS idx_stock_movements_product ON stock_movements(product_id);
    CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs(created_at);
  `);
  ensureColumn("products", "short_description", "TEXT NOT NULL DEFAULT ''");
  ensureColumn("products", "seo_keywords", "TEXT NOT NULL DEFAULT '[]'");
  ensureColumn("products", "created_by", "INTEGER REFERENCES users(id)");
  ensureColumn("products", "updated_by", "INTEGER REFERENCES users(id)");
  ensureColumn("orders", "customer_phone", "TEXT NOT NULL DEFAULT ''");
  ensureColumn("orders", "status_history", "TEXT NOT NULL DEFAULT '[]'");
}
function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}
function verifyPassword(password, storedHash) {
  const parts = storedHash.split(":");
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  const expected = Buffer.from(keyHex, "hex");
  const actual = crypto.scryptSync(password, salt, 64);
  if (expected.length !== actual.length) return false;
  return crypto.timingSafeEqual(expected, actual);
}
function logAudit(userId, userName, action, entityType, entityId, details) {
  db.prepare(
    `INSERT INTO audit_logs (user_id, user_name, action, entity_type, entity_id, details, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(userId, userName, action, entityType, entityId, details, (/* @__PURE__ */ new Date()).toISOString());
}

// server/seed.ts
var SEED_PRODUCTS = [
  {
    name: "Aethel Studio Wireless Headphones",
    sku: "AUD-101",
    category: "Audio & Tech",
    priceCents: 24900,
    lowStockLimit: 12,
    imageUrl: "/src/assets/images/prod_audio_headphones_1797606974258.jpg",
    description: "Closed-back wireless over-ear headphones with 40mm dynamic drivers, active noise isolation, and 38-hour USB-C battery life.",
    tags: ["wireless", "anc", "audio", "studio"],
    variants: [
      { name: "Matte Charcoal", skuSuffix: "CHR", stock: 6 },
      { name: "Warm Silver", skuSuffix: "SLV", stock: 3 }
    ],
    velocityProfile: "high"
  },
  {
    name: "Stagg Matte Gooseneck Kettle",
    sku: "KIT-201",
    category: "Kitchen & Brew",
    priceCents: 16500,
    lowStockLimit: 10,
    imageUrl: "/src/assets/images/prod_ceramic_kettle_1797606974304.jpg",
    description: "Precision variable-temperature electric pour-over kettle with walnut handle and PID temperature hold.",
    tags: ["kettle", "pour-over", "coffee", "kitchen"],
    variants: [
      { name: "Matte White / Walnut", skuSuffix: "WHT", stock: 5 },
      { name: "Matte Black / Walnut", skuSuffix: "BLK", stock: 14 }
    ],
    velocityProfile: "high"
  },
  {
    name: "Keycraft 65% Aluminum Keyboard",
    sku: "WRK-301",
    category: "Workspace",
    priceCents: 18900,
    lowStockLimit: 8,
    imageUrl: "/src/assets/images/prod_mech_keyboard_1797606976501.jpg",
    description: "CNC anodized aluminum 65% mechanical keyboard with gasket mount, hot-swappable switches, and PBT dye-sub keycaps.",
    tags: ["keyboard", "mechanical", "aluminum", "desk"],
    variants: [
      { name: "Tactile Brown", skuSuffix: "BRN", stock: 4 },
      { name: "Linear Red", skuSuffix: "RED", stock: 16 }
    ],
    velocityProfile: "high"
  },
  {
    name: "Northline Waxed Canvas Daypack",
    sku: "BAG-401",
    category: "Carry & Travel",
    priceCents: 19500,
    lowStockLimit: 8,
    imageUrl: "/src/assets/images/prod_leather_pack_1797606974752.jpg",
    description: "22L commuter daypack built from weather-resistant waxed cotton canvas and full-grain vegetable-tanned leather trim.",
    tags: ["backpack", "canvas", "commuter", "leather"],
    variants: [
      { name: "Olive / Saddle Tan", skuSuffix: "OLV", stock: 11 },
      { name: "Slate / Espresso", skuSuffix: "SLT", stock: 4 }
    ],
    velocityProfile: "medium"
  },
  {
    name: "Lumen Articulated LED Task Lamp",
    sku: "LGT-501",
    category: "Lighting",
    priceCents: 14200,
    lowStockLimit: 10,
    imageUrl: "/src/assets/images/prod_desk_lamp_1797606976398.jpg",
    description: "Brushed aluminum architectural desk lamp featuring 95+ CRI dimming and dual-axis counterbalanced joints.",
    tags: ["lamp", "led", "aluminum", "lighting"],
    variants: [
      { name: "Brushed Silver", skuSuffix: "SLV", stock: 19 }
    ],
    velocityProfile: "medium"
  },
  {
    name: "Equilibrium Insulated Flask 532ml",
    sku: "DRK-601",
    category: "Drinkware & Home",
    priceCents: 3800,
    lowStockLimit: 20,
    imageUrl: "/src/assets/images/prod_insulated_flask_1797606976559.jpg",
    description: "Double-wall vacuum-insulated 18/8 stainless steel bottle keeping beverages cold for 24 hours or hot for 12 hours.",
    tags: ["bottle", "insulated", "stainless", "travel"],
    variants: [
      { name: "Sage Matte", skuSuffix: "SAG", stock: 12 },
      { name: "Stone White", skuSuffix: "STN", stock: 28 }
    ],
    velocityProfile: "high"
  },
  {
    name: "Solis USB-C Condenser Mic",
    sku: "AUD-102",
    category: "Audio & Tech",
    priceCents: 12900,
    lowStockLimit: 10,
    imageUrl: "",
    description: "Cardioid desktop condenser microphone with built-in pop filter, gain dial, and zero-latency headphone monitoring.",
    tags: ["microphone", "usb-c", "podcast", "audio"],
    variants: [{ name: "Matte Black", skuSuffix: "BLK", stock: 0 }],
    velocityProfile: "high"
  },
  {
    name: "Vektor GaN 100W Charging Dock",
    sku: "AUD-103",
    category: "Audio & Tech",
    priceCents: 7900,
    lowStockLimit: 15,
    imageUrl: "",
    description: "Four-port GaN desktop power station delivering 100W USB-C PD fast charging across laptops and mobile gear.",
    tags: ["charger", "gan", "usb-c", "power"],
    variants: [{ name: "Space Gray", skuSuffix: "GRY", stock: 34 }],
    velocityProfile: "medium"
  },
  {
    name: "Pulse Braided Thunderbolt 4 Cable",
    sku: "AUD-104",
    category: "Audio & Tech",
    priceCents: 3400,
    lowStockLimit: 25,
    imageUrl: "",
    description: "1.5m braided 40Gbps Thunderbolt 4 and 240W charging cable with anodized aluminum connectors.",
    tags: ["cable", "thunderbolt", "usb-c"],
    variants: [{ name: "1.5m Obsidian", skuSuffix: "15M", stock: 18 }],
    velocityProfile: "high"
  },
  {
    name: "Kanso Ceramic Pour-Over Dripper",
    sku: "KIT-202",
    category: "Kitchen & Brew",
    priceCents: 4200,
    lowStockLimit: 12,
    imageUrl: "",
    description: "Kiln-fired stoneware V60 dripper with spiral interior ribs for balanced extraction and thermal stability.",
    tags: ["dripper", "ceramic", "coffee"],
    variants: [
      { name: "Speckled Cream", skuSuffix: "CRM", stock: 22 },
      { name: "Basalt Gray", skuSuffix: "BAS", stock: 9 }
    ],
    velocityProfile: "medium"
  },
  {
    name: "Tare Digital Espresso Scale",
    sku: "KIT-203",
    category: "Kitchen & Brew",
    priceCents: 6800,
    lowStockLimit: 10,
    imageUrl: "",
    description: "0.1g precision waterproof brew scale with auto-timer, flow-rate readout, and USB-C rechargeable battery.",
    tags: ["scale", "espresso", "barista"],
    variants: [{ name: "Matte Black", skuSuffix: "BLK", stock: 7 }],
    velocityProfile: "high"
  },
  {
    name: "Burr Hand Coffee Grinder",
    sku: "KIT-204",
    category: "Kitchen & Brew",
    priceCents: 11500,
    lowStockLimit: 8,
    imageUrl: "",
    description: "CNC stainless steel 38mm conical burr manual grinder with 40 stepped click settings.",
    tags: ["grinder", "coffee", "manual"],
    variants: [{ name: "Gunmetal", skuSuffix: "GUN", stock: 14 }],
    velocityProfile: "low"
  },
  {
    name: "Double-Wall Glass Espresso Cups (Set of 2)",
    sku: "KIT-205",
    category: "Kitchen & Brew",
    priceCents: 2800,
    lowStockLimit: 16,
    imageUrl: "",
    description: "Hand-blown borosilicate double-wall 90ml espresso glasses engineered to stay cool to the touch.",
    tags: ["glassware", "espresso", "cups"],
    variants: [{ name: "Clear 90ml Pair", skuSuffix: "CLR", stock: 41 }],
    velocityProfile: "medium"
  },
  {
    name: "Walnut Monitor Riser Shelf",
    sku: "WRK-302",
    category: "Workspace",
    priceCents: 13800,
    lowStockLimit: 8,
    imageUrl: "",
    description: "Solid American walnut desk shelf with powder-coated steel legs and integrated under-shelf tray.",
    tags: ["desk", "walnut", "monitor-stand", "ergonomic"],
    variants: [
      { name: "42-inch Standard", skuSuffix: "42I", stock: 6 },
      { name: "32-inch Compact", skuSuffix: "32I", stock: 12 }
    ],
    velocityProfile: "medium"
  },
  {
    name: "Merino Wool Felt Desk Mat",
    sku: "WRK-303",
    category: "Workspace",
    priceCents: 5400,
    lowStockLimit: 14,
    imageUrl: "",
    description: "4mm thick German merino wool desk pad offering acoustic dampening and smooth mouse tracking.",
    tags: ["desk-mat", "wool", "workspace"],
    variants: [
      { name: "Anthracite Large", skuSuffix: "ANT", stock: 26 },
      { name: "Heather Gray Large", skuSuffix: "HTR", stock: 19 }
    ],
    velocityProfile: "medium"
  },
  {
    name: "Machined Aluminum Pen & Tray Set",
    sku: "WRK-304",
    category: "Workspace",
    priceCents: 6200,
    lowStockLimit: 10,
    imageUrl: "",
    description: "Bead-blasted aluminum rollerball pen paired with a weighted single-slot desktop tray.",
    tags: ["stationery", "pen", "aluminum"],
    variants: [{ name: "Silver Anodized", skuSuffix: "SLV", stock: 15 }],
    velocityProfile: "zero"
  },
  {
    name: "Arc Laptop Stand Vertical Dock",
    sku: "WRK-305",
    category: "Workspace",
    priceCents: 4900,
    lowStockLimit: 12,
    imageUrl: "",
    description: "Weighted anodized aluminum vertical cradle with silicone lining for 13-inch to 16-inch laptops.",
    tags: ["laptop-stand", "dock", "aluminum"],
    variants: [{ name: "Space Gray", skuSuffix: "GRY", stock: 29 }],
    velocityProfile: "low"
  },
  {
    name: "Grid Leather Cable Organizer",
    sku: "BAG-402",
    category: "Carry & Travel",
    priceCents: 4600,
    lowStockLimit: 15,
    imageUrl: "",
    description: "Zippered tech pouch with elastic loops, SD card pockets, and flat-lay clamshell opening.",
    tags: ["pouch", "travel", "organizer"],
    variants: [
      { name: "Pebbled Black", skuSuffix: "BLK", stock: 8 },
      { name: "Cognac Tan", skuSuffix: "TAN", stock: 13 }
    ],
    velocityProfile: "medium"
  },
  {
    name: "Transit Ripstop Sling Bag 5L",
    sku: "BAG-403",
    category: "Carry & Travel",
    priceCents: 8400,
    lowStockLimit: 10,
    imageUrl: "",
    description: "Lightweight 210D recycled ripstop crossbody sling with magnetic Fidlock buckle and weatherproof zip.",
    tags: ["sling", "ripstop", "travel"],
    variants: [{ name: "Storm Navy", skuSuffix: "NVY", stock: 17 }],
    velocityProfile: "low"
  },
  {
    name: "Passport & Boarding Wallet",
    sku: "BAG-404",
    category: "Carry & Travel",
    priceCents: 5800,
    lowStockLimit: 10,
    imageUrl: "",
    description: "Slim RFID-shielded travel wallet holding two passports, four cards, and a micro travel pen.",
    tags: ["wallet", "passport", "travel"],
    variants: [{ name: "Chestnut Leather", skuSuffix: "CHS", stock: 21 }],
    velocityProfile: "zero"
  },
  {
    name: "Aero Compression Packing Cubes (3-Pack)",
    sku: "BAG-405",
    category: "Carry & Travel",
    priceCents: 5200,
    lowStockLimit: 12,
    imageUrl: "",
    description: "Breathable ripstop nylon compression packing cubes with dual expansion gussets for carry-on luggage.",
    tags: ["packing-cubes", "luggage", "travel"],
    variants: [{ name: "Slate Set", skuSuffix: "SLT", stock: 9 }],
    velocityProfile: "medium"
  },
  {
    name: "Halo Monitor Light Bar",
    sku: "LGT-502",
    category: "Lighting",
    priceCents: 9800,
    lowStockLimit: 10,
    imageUrl: "",
    description: "Asymmetric optical monitor lamp that illuminates the desk without screen glare, controlled via wireless puck.",
    tags: ["monitor-light", "lighting", "desk"],
    variants: [{ name: "Matte Black", skuSuffix: "BLK", stock: 5 }],
    velocityProfile: "high"
  },
  {
    name: "Amber Glass Portable Table Lantern",
    sku: "LGT-503",
    category: "Lighting",
    priceCents: 11200,
    lowStockLimit: 8,
    imageUrl: "",
    description: "Cordless warm-glow 2200K table lamp with smoked glass diffuser and 24-hour battery life.",
    tags: ["lantern", "cordless", "ambient"],
    variants: [{ name: "Smoked Amber", skuSuffix: "AMB", stock: 16 }],
    velocityProfile: "low"
  },
  {
    name: "Linear Magnetic Under-Shelf Strip",
    sku: "LGT-504",
    category: "Lighting",
    priceCents: 4400,
    lowStockLimit: 12,
    imageUrl: "",
    description: "Motion-activated 40cm warm-white LED bar with USB-C charging and magnetic mounting brackets.",
    tags: ["led-strip", "lighting", "magnetic"],
    variants: [{ name: "40cm Warm White", skuSuffix: "40W", stock: 24 }],
    velocityProfile: "low"
  },
  {
    name: "Stoneware Everyday Mug 350ml",
    sku: "DRK-602",
    category: "Drinkware & Home",
    priceCents: 2400,
    lowStockLimit: 20,
    imageUrl: "",
    description: "Wheel-thrown feel ceramic mug finished in a matte mineral glaze, dishwasher and microwave safe.",
    tags: ["mug", "ceramic", "home"],
    variants: [
      { name: "Oatmeal", skuSuffix: "OAT", stock: 32 },
      { name: "Charcoal", skuSuffix: "CHR", stock: 14 }
    ],
    velocityProfile: "medium"
  },
  {
    name: "Linen & Cork Coaster Set (4-Pack)",
    sku: "DRK-603",
    category: "Drinkware & Home",
    priceCents: 2200,
    lowStockLimit: 15,
    imageUrl: "",
    description: "Four absorbent Portuguese cork coasters wrapped in natural Belgian linen.",
    tags: ["coasters", "cork", "home"],
    variants: [{ name: "Natural Linen", skuSuffix: "NAT", stock: 45 }],
    velocityProfile: "low"
  },
  {
    name: "Nomad Insulated Tumbler 355ml",
    sku: "DRK-604",
    category: "Drinkware & Home",
    priceCents: 3200,
    lowStockLimit: 18,
    imageUrl: "",
    description: "Ceramic-lined stainless coffee tumbler designed to eliminate metallic aftertaste while commuting.",
    tags: ["tumbler", "coffee", "travel"],
    variants: [
      { name: "Sandstone", skuSuffix: "SND", stock: 8 },
      { name: "Forest", skuSuffix: "FOR", stock: 19 }
    ],
    velocityProfile: "high"
  },
  {
    name: "Cedar & Vetiver Soy Candle 220g",
    sku: "DRK-605",
    category: "Drinkware & Home",
    priceCents: 3600,
    lowStockLimit: 12,
    imageUrl: "",
    description: "Hand-poured botanical soy wax candle in reusable smoked glass vessel with 50-hour burn time.",
    tags: ["candle", "home", "soy"],
    variants: [{ name: "220g Glass Jar", skuSuffix: "220", stock: 27 }],
    velocityProfile: "low"
  },
  {
    name: "AcoustiFelt Acoustic Wall Tiles (6-Pack)",
    sku: "WRK-306",
    category: "Workspace",
    priceCents: 7400,
    lowStockLimit: 10,
    imageUrl: "",
    description: "Beveled recycled PET acoustic wall panels engineered to reduce room echo during calls.",
    tags: ["acoustic", "studio", "office"],
    variants: [{ name: "Warm Gray", skuSuffix: "GRY", stock: 11 }],
    velocityProfile: "zero"
  },
  {
    name: "Precision Screwdriver & Bit Kit",
    sku: "WRK-307",
    category: "Workspace",
    priceCents: 4500,
    lowStockLimit: 10,
    imageUrl: "",
    description: "24-piece S2 steel magnetic precision bit set housed in an anodized aluminum slide case.",
    tags: ["tools", "repair", "precision"],
    variants: [{ name: "24-Bit Slate", skuSuffix: "24B", stock: 23 }],
    velocityProfile: "medium"
  },
  {
    name: "Cold Brew Glass Carafe 1L",
    sku: "KIT-206",
    category: "Kitchen & Brew",
    priceCents: 4800,
    lowStockLimit: 10,
    imageUrl: "",
    description: "Borosilicate 1-liter cold brew maker with laser-etched stainless steel mesh filter.",
    tags: ["cold-brew", "carafe", "coffee"],
    variants: [{ name: "1L Borosilicate", skuSuffix: "1L", stock: 15 }],
    velocityProfile: "low"
  },
  {
    name: "MagMount Aluminum Phone Dock",
    sku: "AUD-105",
    category: "Audio & Tech",
    priceCents: 5600,
    lowStockLimit: 12,
    imageUrl: "",
    description: "Weighted desktop magnetic phone stand with 15W Qi2 wireless charging coil and braided USB-C lead.",
    tags: ["charger", "qi2", "stand"],
    variants: [{ name: "Matte Titanium", skuSuffix: "TIT", stock: 4 }],
    velocityProfile: "high"
  }
];
var CUSTOMERS = [
  { name: "Clara Hendricks", email: "clara.h@northstar.co", addr: "418 Pine St, Seattle, WA 98101" },
  { name: "Devon Patel", email: "devon@atelierstudio.io", addr: "92 Mercer St, New York, NY 10012" },
  { name: "Sora Takahashi", email: "sora.t@kurodesign.jp", addr: "1405 Pearl St, Boulder, CO 80302" },
  { name: "Liam OConnor", email: "liam@harborworks.com", addr: "275 Congress St, Portland, ME 04101" },
  { name: "Hannah Lindqvist", email: "hannah@fika-collective.org", addr: "880 Harrison St, San Francisco, CA 94107" },
  { name: "Mateo Rivera", email: "mrivera@verdearch.com", addr: "601 Congress Ave, Austin, TX 78701" },
  { name: "Nadia Kowalski", email: "nadia@craftpress.co", addr: "214 N Fulton St, Chicago, IL 60661" },
  { name: "Owen Brooks", email: "owen.brooks@foundry.dev", addr: "77 Summer St, Boston, MA 02110" }
];
function daysAgoIso(daysAgo, hourOffset = 10) {
  const d = new Date(Date.now() - daysAgo * 24 * 60 * 60 * 1e3);
  d.setUTCHours(hourOffset, Math.floor(daysAgo * 17 % 55), 0, 0);
  return d.toISOString();
}
function seedDatabaseIfEmpty() {
  const userCount = db.prepare("SELECT COUNT(*) as cnt FROM users").get();
  if (userCount.cnt > 0) return;
  const adminPassword = process.env.DEMO_ADMIN_PASSWORD || "AdminPass123!";
  const staffPassword = process.env.DEMO_STAFF_PASSWORD || "StaffPass123!";
  const now = (/* @__PURE__ */ new Date()).toISOString();
  const runSeed = db.transaction(() => {
    const insertUser = db.prepare(
      "INSERT INTO users (name, email, password_hash, role, active, created_at) VALUES (?, ?, ?, ?, 1, ?)"
    );
    const adminInfo = insertUser.run(
      "Elena Vance",
      "admin@stockpilot.demo",
      hashPassword(adminPassword),
      "admin",
      daysAgoIso(45)
    );
    const staff1Info = insertUser.run(
      "Marcus Cole",
      "staff@stockpilot.demo",
      hashPassword(staffPassword),
      "staff",
      daysAgoIso(40)
    );
    const staff2Info = insertUser.run(
      "Maya Lin",
      "maya@stockpilot.demo",
      hashPassword(staffPassword),
      "staff",
      daysAgoIso(32)
    );
    const adminId = Number(adminInfo.lastInsertRowid);
    const staff1Id = Number(staff1Info.lastInsertRowid);
    const staff2Id = Number(staff2Info.lastInsertRowid);
    const insertProduct = db.prepare(`
      INSERT INTO products (name, sku, category, short_description, description, tags, seo_keywords, price_cents, low_stock_limit, image_url, archived, created_by, updated_by, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?)
    `);
    const insertVariant = db.prepare(`
      INSERT INTO variants (product_id, name, sku, price_cents, stock, archived, created_at)
      VALUES (?, ?, ?, ?, ?, 0, ?)
    `);
    const insertMovement = db.prepare(`
      INSERT INTO stock_movements (product_id, variant_id, delta, previous_stock, new_stock, reason, note, reference_order_id, user_id, user_name, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const activeVariants = [];
    const toInrPaise = (baseVal) => Math.max(19900, Math.round(baseVal * 80 / 1e4) * 1e4);
    for (let i = 0; i < SEED_PRODUCTS.length; i++) {
      const p = SEED_PRODUCTS[i];
      const created = daysAgoIso(45 - i % 10);
      const shortDesc = p.description.split(".")[0] + ".";
      const basePricePaise = toInrPaise(p.priceCents);
      const pRes = insertProduct.run(
        p.name,
        p.sku,
        p.category,
        shortDesc,
        p.description,
        JSON.stringify(p.tags),
        JSON.stringify([p.name.toLowerCase(), p.category.toLowerCase(), ...p.tags.slice(0, 2)]),
        basePricePaise,
        p.lowStockLimit,
        p.imageUrl,
        adminId,
        adminId,
        created,
        created
      );
      const productId = Number(pRes.lastInsertRowid);
      for (const v of p.variants) {
        const vSku = `${p.sku}-${v.skuSuffix}`;
        const vPrice = v.priceCents ? toInrPaise(v.priceCents) : basePricePaise;
        const vRes = insertVariant.run(productId, v.name, vSku, vPrice, v.stock, created);
        const variantId = Number(vRes.lastInsertRowid);
        if (v.stock > 0) {
          insertMovement.run(
            productId,
            variantId,
            v.stock,
            0,
            v.stock,
            "initial_stock",
            "Opening catalog inventory seed",
            null,
            adminId,
            "Elena Vance",
            created
          );
        }
        activeVariants.push({
          productId,
          variantId,
          productName: p.name,
          variantName: v.name,
          sku: vSku,
          priceCents: vPrice,
          velocityProfile: p.velocityProfile
        });
      }
    }
    const highPool = activeVariants.filter((v) => v.velocityProfile === "high");
    const medPool = activeVariants.filter((v) => v.velocityProfile === "medium");
    const lowPool = activeVariants.filter((v) => v.velocityProfile === "low");
    const insertOrder = db.prepare(`
      INSERT INTO orders (order_number, customer_name, customer_email, customer_phone, shipping_address, notes, status, status_history, total_cents, created_by, placed_at, packed_at, shipped_at, delivered_at, cancelled_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const insertOrderItem = db.prepare(`
      INSERT INTO order_items (order_id, product_id, variant_id, product_name, variant_name, sku, quantity, unit_price_cents)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (let idx = 0; idx < 58; idx++) {
      const daysAgo = idx < 5 ? 0 : Math.min(28, Math.floor((idx - 4) * 0.52) + 1);
      const placedAt = idx < 5 ? new Date(Date.now() - (idx + 1) * 45 * 60 * 1e3).toISOString() : daysAgoIso(daysAgo, 9 + idx % 9);
      let status;
      if (daysAgo === 0) {
        status = idx % 2 === 0 ? "placed" : "packed";
      } else if (daysAgo <= 2) {
        status = idx % 3 === 0 ? "packed" : "shipped";
      } else if (idx % 14 === 0) {
        status = "cancelled";
      } else if (daysAgo <= 5) {
        status = "shipped";
      } else {
        status = "delivered";
      }
      const packedAt = status === "packed" || status === "shipped" || status === "delivered" ? new Date(new Date(placedAt).getTime() + 2 * 3600 * 1e3).toISOString() : null;
      const shippedAt = status === "shipped" || status === "delivered" ? new Date(new Date(placedAt).getTime() + 18 * 3600 * 1e3).toISOString() : null;
      const deliveredAt = status === "delivered" ? new Date(new Date(placedAt).getTime() + 72 * 3600 * 1e3).toISOString() : null;
      const cancelledAt = status === "cancelled" ? new Date(new Date(placedAt).getTime() + 3 * 3600 * 1e3).toISOString() : null;
      const updatedAt = deliveredAt || cancelledAt || shippedAt || packedAt || placedAt;
      const customer = CUSTOMERS[idx % CUSTOMERS.length];
      const creatorId = idx % 3 === 0 ? adminId : idx % 3 === 1 ? staff1Id : staff2Id;
      const creatorName = creatorId === adminId ? "Elena Vance" : creatorId === staff1Id ? "Marcus Cole" : "Maya Lin";
      const history = [
        { status: "placed", changedAt: placedAt, changedBy: creatorName, note: "Order created" }
      ];
      if (packedAt) history.push({ status: "packed", changedAt: packedAt, changedBy: creatorName, note: "Packed for dispatch" });
      if (shippedAt) history.push({ status: "shipped", changedAt: shippedAt, changedBy: creatorName, note: "Carrier pickup" });
      if (deliveredAt) history.push({ status: "delivered", changedAt: deliveredAt, changedBy: "Carrier", note: "Delivered to customer" });
      if (cancelledAt) history.push({ status: "cancelled", changedAt: cancelledAt, changedBy: creatorName, note: "Cancelled before shipment" });
      const itemCount = idx % 3 + 1;
      const chosenItems = [];
      const usedVariantIds = /* @__PURE__ */ new Set();
      for (let j = 0; j < itemCount; j++) {
        let pool = highPool;
        if (j === 1 || idx % 5 === 0) pool = medPool;
        if (j === 2 && idx % 4 === 0) pool = lowPool;
        if (pool.length === 0) pool = highPool;
        const candidate = pool[(idx * 3 + j * 5) % pool.length];
        if (usedVariantIds.has(candidate.variantId)) continue;
        usedVariantIds.add(candidate.variantId);
        const qty = candidate.velocityProfile === "high" ? (idx + j) % 3 + 1 : 1;
        chosenItems.push({ ref: candidate, qty });
      }
      const totalCents = chosenItems.reduce(
        (sum, item) => sum + item.ref.priceCents * item.qty,
        0
      );
      const orderNum = `SP-${String(1001 + idx).padStart(4, "0")}`;
      const phone = `+1 (555) 01${String((idx * 7 + 12) % 90 + 10)}-${String(1e3 + idx * 137 % 8999)}`;
      const oRes = insertOrder.run(
        orderNum,
        customer.name,
        customer.email,
        phone,
        customer.addr,
        idx % 7 === 0 ? "Include gift receipt" : "",
        status,
        JSON.stringify(history),
        totalCents,
        creatorId,
        placedAt,
        packedAt,
        shippedAt,
        deliveredAt,
        cancelledAt,
        updatedAt
      );
      const orderId = Number(oRes.lastInsertRowid);
      for (const item of chosenItems) {
        insertOrderItem.run(
          orderId,
          item.ref.productId,
          item.ref.variantId,
          item.ref.productName,
          item.ref.variantName,
          item.ref.sku,
          item.qty,
          item.ref.priceCents
        );
        const currentRow = db.prepare("SELECT stock FROM variants WHERE id = ?").get(item.ref.variantId);
        const currentStock = currentRow.stock;
        insertMovement.run(
          item.ref.productId,
          item.ref.variantId,
          -item.qty,
          currentStock + item.qty,
          currentStock,
          "order_placed",
          `Order ${orderNum}`,
          orderId,
          creatorId,
          creatorName,
          placedAt
        );
        if (status === "cancelled" && cancelledAt) {
          insertMovement.run(
            item.ref.productId,
            item.ref.variantId,
            item.qty,
            currentStock,
            currentStock + item.qty,
            "order_cancelled",
            `Cancelled order ${orderNum}`,
            orderId,
            creatorId,
            creatorName,
            cancelledAt
          );
        }
      }
    }
    const restockSample = highPool[0];
    if (restockSample) {
      const row = db.prepare("SELECT stock FROM variants WHERE id = ?").get(restockSample.variantId);
      insertMovement.run(
        restockSample.productId,
        restockSample.variantId,
        15,
        Math.max(0, row.stock - 15),
        row.stock,
        "restock_received",
        "PO-8841 vendor shipment received",
        null,
        adminId,
        "Elena Vance",
        daysAgoIso(4, 14)
      );
    }
    void now;
  });
  runSeed();
}

// server/routes.ts
import crypto3 from "node:crypto";
import fs2 from "node:fs";
import path2 from "node:path";

// server/auth.ts
import crypto2 from "node:crypto";
var RUNTIME_SECRET = process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim().length >= 16 ? process.env.SESSION_SECRET.trim() : crypto2.randomBytes(32).toString("hex");
var SESSION_COOKIE_NAME = "stockpilot_session";
var TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1e3;
function signAuthToken(user) {
  const payload = {
    uid: user.id,
    role: user.role,
    exp: Date.now() + TOKEN_TTL_MS
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = crypto2.createHmac("sha256", RUNTIME_SECRET).update(encoded).digest("base64url");
  return `${encoded}.${sig}`;
}
function verifyAuthToken(token) {
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;
  const expectedSig = crypto2.createHmac("sha256", RUNTIME_SECRET).update(encoded).digest("base64url");
  const sigBuf = Buffer.from(sig, "utf8");
  const expectedBuf = Buffer.from(expectedSig, "utf8");
  if (sigBuf.length !== expectedBuf.length) return null;
  if (!crypto2.timingSafeEqual(sigBuf, expectedBuf)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
    if (!parsed || typeof parsed.uid !== "number" || typeof parsed.exp !== "number") {
      return null;
    }
    if (Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}
function parseCookies(cookieHeader) {
  if (!cookieHeader) return {};
  const result = {};
  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) result[key] = decodeURIComponent(val);
  }
  return result;
}
function isSameOriginMutation(req) {
  if (req.method === "GET" || req.method === "HEAD" || req.method === "OPTIONS") {
    return true;
  }
  if (req.get("X-Requested-With") === "XMLHttpRequest") {
    return true;
  }
  const origin = req.get("Origin");
  const host = req.get("X-Forwarded-Host") || req.get("Host");
  if (!origin || !host) return false;
  try {
    const parsed = new URL(origin);
    return parsed.host === host;
  } catch {
    return false;
  }
}
function setSessionCookie(req, res, token) {
  const isSecure = req.secure || req.get("X-Forwarded-Proto") === "https";
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    "Path=/",
    "HttpOnly",
    `Max-Age=${Math.floor(TOKEN_TTL_MS / 1e3)}`
  ];
  if (isSecure) {
    parts.push("Secure", "SameSite=None", "Partitioned");
  } else {
    parts.push("SameSite=Lax");
  }
  res.setHeader("Set-Cookie", parts.join("; "));
}
function clearSessionCookie(req, res) {
  const isSecure = req.secure || req.get("X-Forwarded-Proto") === "https";
  const parts = [`${SESSION_COOKIE_NAME}=`, "Path=/", "HttpOnly", "Max-Age=0"];
  if (isSecure) {
    parts.push("Secure", "SameSite=None", "Partitioned");
  } else {
    parts.push("SameSite=Lax");
  }
  res.setHeader("Set-Cookie", parts.join("; "));
}
function requireAuth(req, res, next) {
  const authHeader = req.get("Authorization");
  let token = null;
  let usedCookie = false;
  if (authHeader && authHeader.startsWith("Bearer ")) {
    token = authHeader.slice(7).trim();
  } else {
    const cookies = parseCookies(req.get("Cookie"));
    if (cookies[SESSION_COOKIE_NAME]) {
      token = cookies[SESSION_COOKIE_NAME];
      usedCookie = true;
    }
  }
  if (!token) {
    res.status(401).json({ error: "Authentication required. Please sign in." });
    return;
  }
  if (usedCookie && !isSameOriginMutation(req)) {
    res.status(403).json({ error: "Cross-origin cookie mutation rejected." });
    return;
  }
  const payload = verifyAuthToken(token);
  if (!payload) {
    res.status(401).json({ error: "Session expired or invalid. Please sign in again." });
    return;
  }
  const user = db.prepare("SELECT id, name, email, role, active FROM users WHERE id = ?").get(payload.uid);
  if (!user || !user.active) {
    res.status(401).json({ error: "Account is disabled or no longer exists." });
    return;
  }
  req.user = user;
  next();
}
function requireAdmin(req, res, next) {
  if (!req.user) {
    res.status(401).json({ error: "Authentication required." });
    return;
  }
  if (req.user.role !== "admin") {
    res.status(403).json({ error: "Access denied. Admin privileges required." });
    return;
  }
  next();
}

// server/rateLimit.ts
var stores = /* @__PURE__ */ new Map();
function createRateLimiter(options) {
  const bucketMap = /* @__PURE__ */ new Map();
  stores.set(options.keyPrefix, bucketMap);
  return (req, res, next) => {
    const now = Date.now();
    const cutoff = now - options.windowMs;
    const authReq = req;
    const clientIp = req.ip || req.socket.remoteAddress || "unknown";
    const identity = options.useUserKey && authReq.user ? `user:${authReq.user.id}` : `ip:${clientIp}`;
    const key = `${options.keyPrefix}:${identity}`;
    let bucket = bucketMap.get(key);
    if (!bucket) {
      bucket = { timestamps: [] };
      bucketMap.set(key, bucket);
    }
    bucket.timestamps = bucket.timestamps.filter((ts) => ts > cutoff);
    if (bucket.timestamps.length >= options.maxRequests) {
      const oldest = bucket.timestamps[0] ?? now;
      const retryAfterSec = Math.max(1, Math.ceil((oldest + options.windowMs - now) / 1e3));
      res.setHeader("Retry-After", String(retryAfterSec));
      res.status(429).json({
        error: options.message,
        retryAfterSeconds: retryAfterSec
      });
      return;
    }
    bucket.timestamps.push(now);
    next();
  };
}

// server/ai.ts
import { GoogleGenAI } from "@google/genai";
function getAiClient() {
  const apiKey = (process.env.GEMINI_API_KEY || process.env.AI_API_KEY || "").trim();
  if (!apiKey || apiKey === "MY_GEMINI_API_KEY" || apiKey === "your_ai_api_key") {
    const err = new Error("Gemini API key is not configured on the server.");
    err.statusCode = 503;
    throw err;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { "User-Agent": "aistudio-build" } }
  });
}
async function withTimeout(promise, ms, label) {
  let timer;
  try {
    return await Promise.race([
      promise,
      new Promise((_, reject) => {
        timer = setTimeout(() => {
          const err = new Error(`${label} timed out after ${Math.round(ms / 1e3)}s.`);
          err.statusCode = 504;
          reject(err);
        }, ms);
      })
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}
async function generateProductCopy(input) {
  const ai = getAiClient();
  const prompt = [
    `Product name: ${input.name.slice(0, 140)}`,
    `Category: ${input.category.slice(0, 80)}`,
    input.sku ? `SKU: ${input.sku.slice(0, 40)}` : "",
    typeof input.priceDollars === "number" ? `Price: \u20B9${input.priceDollars.toFixed(2)}` : "",
    input.features ? `Product features: ${input.features.slice(0, 400)}` : "",
    input.targetAudience ? `Target audience: ${input.targetAudience.slice(0, 160)}` : "",
    input.keywords ? `Optional keywords: ${input.keywords.slice(0, 200)}` : "",
    `Desired tone: ${(input.tone || "Clear, modern, concise e-commerce copy").slice(0, 100)}`
  ].filter(Boolean).join("\n");
  const interaction = await withTimeout(
    ai.interactions.create({
      model: "gemini-4-hydrogen",
      input: prompt,
      system_instruction: "You are an e-commerce catalog merchandiser. Return valid JSON containing: a refined product title, a crisp 1-sentence shortDescription (under 140 chars), a detailedDescription (2-4 accurate sentences with zero hype fluff or emojis), 3-6 lowercase hyphenated tags, and 4-6 concise SEO keywords based strictly on the provided details.",
      store: false,
      response_format: {
        type: "text",
        mime_type: "application/json",
        schema: {
          type: "object",
          properties: {
            title: { type: "string", description: "Refined product title." },
            shortDescription: {
              type: "string",
              description: "One concise summary sentence for product cards."
            },
            detailedDescription: {
              type: "string",
              description: "2 to 4 sentence detailed catalog description."
            },
            tags: {
              type: "array",
              items: { type: "string" },
              description: "3 to 6 lowercase catalog tags."
            },
            seoKeywords: {
              type: "array",
              items: { type: "string" },
              description: "4 to 6 concise SEO search phrases."
            }
          },
          required: ["title", "shortDescription", "detailedDescription", "tags", "seoKeywords"]
        }
      }
    }),
    12e3,
    "AI product description"
  );
  const rawText = interaction.output_text?.trim();
  if (!rawText) {
    const err = new Error("AI returned an empty response.");
    err.statusCode = 502;
    throw err;
  }
  let parsed;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    const err = new Error("AI returned malformed JSON.");
    err.statusCode = 502;
    throw err;
  }
  const obj = parsed;
  if (typeof obj.title !== "string" || !obj.title.trim() || typeof obj.shortDescription !== "string" || !obj.shortDescription.trim() || typeof obj.detailedDescription !== "string" || !obj.detailedDescription.trim() || !Array.isArray(obj.tags) || !Array.isArray(obj.seoKeywords)) {
    const err = new Error("AI response was missing required fields.");
    err.statusCode = 502;
    throw err;
  }
  const cleanTags = obj.tags.filter((t) => typeof t === "string" && t.trim().length > 0).map((t) => t.trim().toLowerCase().replace(/\s+/g, "-")).slice(0, 6);
  const cleanKeywords = obj.seoKeywords.filter((k) => typeof k === "string" && k.trim().length > 0).map((k) => k.trim().toLowerCase()).slice(0, 8);
  return {
    title: obj.title.trim(),
    shortDescription: obj.shortDescription.trim(),
    detailedDescription: obj.detailedDescription.trim(),
    tags: cleanTags,
    seoKeywords: cleanKeywords
  };
}
async function generateRestockInsights(items) {
  const ai = getAiClient();
  const condensed = items.slice(0, 12).map((item) => ({
    sku: item.sku,
    name: item.name,
    currentStock: item.currentStock,
    sold30d: item.sold30d,
    daysLeft: item.daysLeft,
    recommendedReorderQty: item.recommendedReorderQty
  }));
  const interaction = await withTimeout(
    ai.interactions.create({
      model: "gemini-4-hydrogen",
      input: `Analyze these inventory velocity metrics from the past 30 days and return an executive purchasing briefing:
${JSON.stringify(condensed)}`,
      system_instruction: "You are an inventory operations planner. Summarize urgent stock risks in 2 concise sentences and list the top 3-5 SKU reorder actions with brief data-grounded rationale.",
      store: false,
      response_format: {
        type: "text",
        mime_type: "application/json",
        schema: {
          type: "object",
          properties: {
            summary: { type: "string", description: "2-sentence operational purchasing summary." },
            priorities: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  sku: { type: "string" },
                  action: { type: "string" },
                  rationale: { type: "string" }
                },
                required: ["sku", "action", "rationale"]
              }
            }
          },
          required: ["summary", "priorities"]
        }
      }
    }),
    12e3,
    "AI restock briefing"
  );
  const rawText = interaction.output_text?.trim();
  if (!rawText) {
    const err = new Error("AI returned an empty restock briefing.");
    err.statusCode = 502;
    throw err;
  }
  let parsed;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    const err = new Error("AI returned malformed JSON.");
    err.statusCode = 502;
    throw err;
  }
  const obj = parsed;
  if (typeof obj.summary !== "string" || !Array.isArray(obj.priorities)) {
    const err = new Error("AI restock briefing was missing required fields.");
    err.statusCode = 502;
    throw err;
  }
  const priorities = obj.priorities.filter(
    (p) => Boolean(p) && typeof p.sku === "string" && typeof p.action === "string" && typeof p.rationale === "string"
  ).slice(0, 6);
  return {
    summary: obj.summary.trim(),
    priorities
  };
}

// server/routes.ts
var HttpError = class extends Error {
  constructor(statusCode, message) {
    super(message);
    this.statusCode = statusCode;
  }
};
var VALID_CATEGORIES = [
  "Audio & Tech",
  "Kitchen & Brew",
  "Workspace",
  "Carry & Travel",
  "Lighting",
  "Drinkware & Home"
];
var ALLOWED_ORDER_TRANSITIONS = {
  placed: ["packed", "cancelled"],
  packed: ["shipped", "cancelled"],
  shipped: ["delivered"],
  delivered: [],
  cancelled: []
};
function sanitizeImageUrl(raw) {
  if (typeof raw !== "string") return "";
  const trimmed = raw.trim();
  if (!trimmed) return "";
  if (trimmed.startsWith("/src/assets/images/") || trimmed.startsWith("/api/uploads/")) {
    return trimmed;
  }
  throw new HttpError(400, "Invalid image path. Upload an image file or select a catalog asset.");
}
function validateImageMagicBytes(buf, ext) {
  if (buf.byteLength < 12) return false;
  if (ext === "png") {
    return buf[0] === 137 && buf[1] === 80 && buf[2] === 78 && buf[3] === 71 && buf[4] === 13 && buf[5] === 10 && buf[6] === 26 && buf[7] === 10;
  }
  if (ext === "jpg") {
    return buf[0] === 255 && buf[1] === 216 && buf[2] === 255;
  }
  if (ext === "webp") {
    return buf.subarray(0, 4).toString("ascii") === "RIFF" && buf.subarray(8, 12).toString("ascii") === "WEBP";
  }
  return false;
}
function escapeCsvCell(value) {
  const str = value === null || value === void 0 ? "" : String(value);
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}
function parseIntId(raw, label) {
  const n = Number(raw);
  if (!Number.isInteger(n) || n <= 0) {
    throw new HttpError(400, `Invalid ${label}.`);
  }
  return n;
}
function safeJsonArray(raw) {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}
function registerRoutes(app) {
  const loginLimiter = createRateLimiter({
    windowMs: 15 * 60 * 1e3,
    maxRequests: 15,
    keyPrefix: "login",
    message: "Too many login attempts. Please wait a few minutes before trying again."
  });
  const aiLimiter = createRateLimiter({
    windowMs: 10 * 60 * 1e3,
    maxRequests: 25,
    keyPrefix: "ai",
    useUserKey: true,
    message: "AI rate limit reached. Please wait a few minutes or enter the text manually."
  });
  app.get("/api/health", (_req, res) => {
    res.json({ ok: true, timestamp: (/* @__PURE__ */ new Date()).toISOString() });
  });
  app.post("/api/auth/login", loginLimiter, (req, res) => {
    const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
    const password = typeof req.body?.password === "string" ? req.body.password : "";
    if (!email || !password) {
      res.status(400).json({ error: "Email and password are required." });
      return;
    }
    const row = db.prepare("SELECT id, name, email, password_hash, role, active FROM users WHERE email = ?").get(email);
    if (!row || !verifyPassword(password, row.password_hash)) {
      res.status(401).json({ error: "Invalid email or password." });
      return;
    }
    if (!row.active) {
      res.status(403).json({ error: "This account has been deactivated by an administrator." });
      return;
    }
    const token = signAuthToken({ id: row.id, role: row.role });
    setSessionCookie(req, res, token);
    res.json({
      token,
      user: {
        id: row.id,
        name: row.name,
        email: row.email,
        role: row.role
      }
    });
  });
  app.post("/api/auth/logout", (req, res) => {
    clearSessionCookie(req, res);
    res.json({ ok: true });
  });
  app.get("/api/auth/me", requireAuth, (req, res) => {
    res.json({ user: req.user });
  });
  app.get("/api/staff", requireAuth, requireAdmin, (req, res) => {
    const search = typeof req.query.search === "string" ? req.query.search.trim().toLowerCase() : "";
    let staff = db.prepare(
      "SELECT id, name, email, role, active, created_at as createdAt FROM users ORDER BY created_at DESC"
    ).all();
    if (search) {
      staff = staff.filter(
        (m) => m.name.toLowerCase().includes(search) || m.email.toLowerCase().includes(search) || m.role.toLowerCase().includes(search)
      );
    }
    res.json({ staff });
  });
  app.post("/api/staff", requireAuth, requireAdmin, (req, res) => {
    const name = typeof req.body?.name === "string" ? req.body.name.trim() : "";
    const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
    const password = typeof req.body?.password === "string" ? req.body.password : "";
    const role = req.body?.role === "admin" ? "admin" : req.body?.role === "staff" ? "staff" : "";
    if (name.length < 2 || name.length > 80) {
      res.status(400).json({ error: "Name must be between 2 and 80 characters." });
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      res.status(400).json({ error: "Please enter a valid email address." });
      return;
    }
    if (password.length < 8) {
      res.status(400).json({ error: "Password must be at least 8 characters." });
      return;
    }
    if (!role) {
      res.status(400).json({ error: "Role must be either admin or staff." });
      return;
    }
    const existing = db.prepare("SELECT id FROM users WHERE email = ?").get(email);
    if (existing) {
      res.status(409).json({ error: "An account with this email already exists." });
      return;
    }
    const createdAt = (/* @__PURE__ */ new Date()).toISOString();
    const info = db.prepare(
      "INSERT INTO users (name, email, password_hash, role, active, created_at) VALUES (?, ?, ?, ?, 1, ?)"
    ).run(name, email, hashPassword(password), role, createdAt);
    const newId = Number(info.lastInsertRowid);
    logAudit(
      req.user.id,
      req.user.name,
      "staff_created",
      "user",
      newId,
      `Created ${role} account for ${email}`
    );
    res.status(201).json({
      member: {
        id: newId,
        name,
        email,
        role,
        active: 1,
        createdAt
      }
    });
  });
  const handleUpdateStaff = (req, res) => {
    try {
      const targetId = parseIntId(req.params.id, "staff id");
      const target = db.prepare(
        "SELECT id, name, email, role, active, created_at as createdAt FROM users WHERE id = ?"
      ).get(targetId);
      if (!target) {
        res.status(404).json({ error: "Team member not found." });
        return;
      }
      const nextActive = typeof req.body?.active === "boolean" ? req.body.active ? 1 : 0 : target.active;
      const nextRole = req.body?.role === "admin" || req.body?.role === "staff" ? req.body.role : target.role;
      const nextName = typeof req.body?.name === "string" && req.body.name.trim().length >= 2 ? req.body.name.trim() : target.name;
      const nextEmail = typeof req.body?.email === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(req.body.email.trim()) ? req.body.email.trim().toLowerCase() : target.email;
      const newPassword = typeof req.body?.password === "string" ? req.body.password : "";
      if (newPassword && newPassword.length < 8) {
        res.status(400).json({ error: "Temporary password must be at least 8 characters." });
        return;
      }
      if (nextEmail !== target.email) {
        const dup = db.prepare("SELECT id FROM users WHERE email = ? AND id != ?").get(nextEmail, targetId);
        if (dup) {
          res.status(409).json({ error: "Another account already uses this email." });
          return;
        }
      }
      if (req.user?.id === targetId && (nextActive === 0 || nextRole !== "admin")) {
        res.status(400).json({ error: "You cannot deactivate or demote your own admin account." });
        return;
      }
      if (newPassword) {
        db.prepare(
          "UPDATE users SET name = ?, email = ?, role = ?, active = ?, password_hash = ? WHERE id = ?"
        ).run(nextName, nextEmail, nextRole, nextActive, hashPassword(newPassword), targetId);
      } else {
        db.prepare("UPDATE users SET name = ?, email = ?, role = ?, active = ? WHERE id = ?").run(
          nextName,
          nextEmail,
          nextRole,
          nextActive,
          targetId
        );
      }
      logAudit(
        req.user.id,
        req.user.name,
        "staff_updated",
        "user",
        targetId,
        `Updated ${nextEmail} (role=${nextRole}, active=${nextActive}${newPassword ? ", password reset" : ""})`
      );
      res.json({
        member: {
          ...target,
          name: nextName,
          email: nextEmail,
          role: nextRole,
          active: nextActive
        }
      });
    } catch (err) {
      if (err instanceof HttpError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      res.status(500).json({ error: "Failed to update team member." });
    }
  };
  app.put("/api/staff/:id", requireAuth, requireAdmin, handleUpdateStaff);
  app.patch("/api/staff/:id", requireAuth, requireAdmin, handleUpdateStaff);
  app.patch("/api/staff/:id/status", requireAuth, requireAdmin, handleUpdateStaff);
  app.post("/api/upload", requireAuth, (req, res) => {
    const dataUrl = typeof req.body?.dataUrl === "string" ? req.body.dataUrl : "";
    const match = /^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
    if (!match) {
      res.status(400).json({ error: "Upload must be a PNG, JPEG, or WebP image." });
      return;
    }
    const ext = match[1] === "jpeg" ? "jpg" : match[1];
    const buf = Buffer.from(match[2], "base64");
    if (buf.byteLength === 0 || buf.byteLength > 5 * 1024 * 1024) {
      res.status(400).json({ error: "Image file must be under 5 MB." });
      return;
    }
    if (!validateImageMagicBytes(buf, ext)) {
      res.status(400).json({ error: "Image file content does not match a valid PNG, JPEG, or WebP file." });
      return;
    }
    const fileName = `${crypto3.randomUUID()}.${ext}`;
    const dest = path2.resolve(uploadsDir, fileName);
    if (!dest.startsWith(uploadsDir + path2.sep)) {
      res.status(400).json({ error: "Invalid upload path." });
      return;
    }
    fs2.writeFileSync(dest, buf);
    res.status(201).json({ url: `/api/uploads/${fileName}` });
  });
  app.get("/api/uploads/:filename", (req, res) => {
    const filename = req.params.filename;
    if (!/^[a-zA-Z0-9_-]+\.(png|jpg|jpeg|webp)$/.test(filename)) {
      res.status(400).json({ error: "Invalid file name." });
      return;
    }
    const resolved = path2.resolve(uploadsDir, filename);
    if (!resolved.startsWith(uploadsDir + path2.sep) || !fs2.existsSync(resolved)) {
      res.status(404).json({ error: "Image not found." });
      return;
    }
    const ext = path2.extname(filename).toLowerCase();
    const mime = ext === ".png" ? "image/png" : ext === ".webp" ? "image/webp" : "image/jpeg";
    res.setHeader("Content-Type", mime);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cache-Control", "public, max-age=86400");
    res.sendFile(resolved);
  });
  app.get("/api/products", requireAuth, (req, res) => {
    const search = typeof req.query.search === "string" ? req.query.search.trim().toLowerCase() : "";
    const category = typeof req.query.category === "string" ? req.query.category.trim() : "";
    const stockLevel = typeof req.query.stockLevel === "string" ? req.query.stockLevel : "all";
    const minPrice = req.query.minPrice !== void 0 && req.query.minPrice !== "" ? Number(req.query.minPrice) : null;
    const maxPrice = req.query.maxPrice !== void 0 && req.query.maxPrice !== "" ? Number(req.query.maxPrice) : null;
    const sort = typeof req.query.sort === "string" ? req.query.sort : "name_asc";
    const productRows = db.prepare(
      `SELECT id, name, sku, category, short_description as shortDescription, description,
                tags, seo_keywords as seoKeywords, price_cents as priceCents,
                low_stock_limit as lowStockLimit, image_url as imageUrl, archived,
                created_at as createdAt, updated_at as updatedAt
         FROM products`
    ).all();
    const variantRows = db.prepare(
      `SELECT id, product_id as productId, name, sku, price_cents as priceCents, stock, archived
         FROM variants
         ORDER BY id ASC`
    ).all();
    const variantsByProduct = /* @__PURE__ */ new Map();
    for (const v of variantRows) {
      const list = variantsByProduct.get(v.productId) || [];
      list.push(v);
      variantsByProduct.set(v.productId, list);
    }
    let items = productRows.map((p) => {
      const allVars = variantsByProduct.get(p.id) || [];
      const activeVars = p.archived ? allVars : allVars.filter((v) => !v.archived);
      const totalStock = activeVars.reduce((sum, v) => sum + v.stock, 0);
      const tags = safeJsonArray(p.tags);
      const seoKeywords = safeJsonArray(p.seoKeywords);
      const stockStatus = p.archived ? "archived" : totalStock === 0 ? "out_of_stock" : totalStock <= p.lowStockLimit ? "low_stock" : "in_stock";
      return {
        ...p,
        tags,
        seoKeywords,
        variants: activeVars.map((v) => ({
          ...v,
          effectivePriceCents: v.priceCents ?? p.priceCents
        })),
        totalStock,
        stockStatus
      };
    });
    if (stockLevel === "archived") {
      items = items.filter((p) => p.archived === 1);
    } else {
      items = items.filter((p) => p.archived === 0);
      if (stockLevel === "in_stock") items = items.filter((p) => p.stockStatus === "in_stock");
      if (stockLevel === "low_stock") items = items.filter((p) => p.stockStatus === "low_stock");
      if (stockLevel === "out_of_stock") items = items.filter((p) => p.stockStatus === "out_of_stock");
    }
    if (category && category !== "all") {
      items = items.filter((p) => p.category === category);
    }
    if (search) {
      items = items.filter(
        (p) => p.name.toLowerCase().includes(search) || p.sku.toLowerCase().includes(search) || p.category.toLowerCase().includes(search) || p.tags.some((t) => t.toLowerCase().includes(search)) || p.variants.some(
          (v) => v.sku.toLowerCase().includes(search) || v.name.toLowerCase().includes(search)
        )
      );
    }
    if (minPrice !== null && Number.isFinite(minPrice)) {
      items = items.filter((p) => p.priceCents >= Math.round(minPrice * 100));
    }
    if (maxPrice !== null && Number.isFinite(maxPrice)) {
      items = items.filter((p) => p.priceCents <= Math.round(maxPrice * 100));
    }
    items.sort((a, b) => {
      switch (sort) {
        case "name_desc":
          return b.name.localeCompare(a.name);
        case "price_asc":
          return a.priceCents - b.priceCents;
        case "price_desc":
          return b.priceCents - a.priceCents;
        case "stock_asc":
          return a.totalStock - b.totalStock;
        case "stock_desc":
          return b.totalStock - a.totalStock;
        case "newest":
          return b.createdAt.localeCompare(a.createdAt);
        case "name_asc":
        default:
          return a.name.localeCompare(b.name);
      }
    });
    res.json({
      products: items,
      categories: VALID_CATEGORIES
    });
  });
  app.get("/api/products/:id", requireAuth, (req, res) => {
    try {
      const id = parseIntId(req.params.id, "product id");
      const product = db.prepare(
        `SELECT id, name, sku, category, short_description as shortDescription, description,
                  tags, seo_keywords as seoKeywords, price_cents as priceCents,
                  low_stock_limit as lowStockLimit, image_url as imageUrl, archived,
                  created_at as createdAt, updated_at as updatedAt
           FROM products WHERE id = ?`
      ).get(id);
      if (!product) {
        res.status(404).json({ error: "Product not found." });
        return;
      }
      const variants = db.prepare(
        `SELECT id, product_id as productId, name, sku, price_cents as priceCents, stock, archived
           FROM variants WHERE product_id = ? AND archived = 0 ORDER BY id ASC`
      ).all(id);
      const movements = db.prepare(
        `SELECT m.id, m.delta, m.previous_stock as previousStock, m.new_stock as newStock,
                  m.reason, m.note, m.user_name as userName, m.created_at as createdAt,
                  v.name as variantName, v.sku as sku
           FROM stock_movements m
           JOIN variants v ON v.id = m.variant_id
           WHERE m.product_id = ?
           ORDER BY m.created_at DESC, m.id DESC
           LIMIT 30`
      ).all(id);
      res.json({
        product: {
          ...product,
          tags: safeJsonArray(product.tags),
          seoKeywords: safeJsonArray(product.seoKeywords),
          variants
        },
        movements
      });
    } catch (err) {
      if (err instanceof HttpError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      res.status(500).json({ error: "Failed to load product." });
    }
  });
  app.post("/api/products", requireAuth, (req, res) => {
    try {
      const name = typeof req.body?.name === "string" ? req.body.name.trim() : "";
      const sku = typeof req.body?.sku === "string" ? req.body.sku.trim().toUpperCase() : "";
      const category = typeof req.body?.category === "string" ? req.body.category.trim() : "";
      const shortDescription = typeof req.body?.shortDescription === "string" ? req.body.shortDescription.trim() : "";
      const description = typeof req.body?.description === "string" ? req.body.description.trim() : "";
      const priceCents = Number(req.body?.priceCents);
      const lowStockLimit = Number(req.body?.lowStockLimit ?? 10);
      const imageUrl = sanitizeImageUrl(req.body?.imageUrl);
      const rawTags = Array.isArray(req.body?.tags) ? req.body.tags : [];
      const tags = rawTags.filter((t) => typeof t === "string" && t.trim().length > 0).map((t) => t.trim().toLowerCase()).slice(0, 10);
      const rawSeo = Array.isArray(req.body?.seoKeywords) ? req.body.seoKeywords : [];
      const seoKeywords = rawSeo.filter((k) => typeof k === "string" && k.trim().length > 0).map((k) => k.trim().toLowerCase()).slice(0, 10);
      const rawVariants = Array.isArray(req.body?.variants) ? req.body.variants : [];
      if (name.length < 2 || name.length > 140) {
        throw new HttpError(400, "Product name must be between 2 and 140 characters.");
      }
      if (!/^[A-Z0-9-]{2,32}$/.test(sku)) {
        throw new HttpError(400, "SKU must be 2-32 uppercase letters, numbers, or hyphens.");
      }
      if (!category) {
        throw new HttpError(400, "Category is required.");
      }
      if (!Number.isInteger(priceCents) || priceCents < 0) {
        throw new HttpError(400, "Price must be a valid non-negative amount.");
      }
      if (!Number.isInteger(lowStockLimit) || lowStockLimit < 0) {
        throw new HttpError(400, "Low-stock limit must be a non-negative integer.");
      }
      if (rawVariants.length === 0) {
        throw new HttpError(400, "At least one product variant is required.");
      }
      const cleanVariants = [];
      const seenSkus = /* @__PURE__ */ new Set();
      for (const v of rawVariants) {
        const vName = typeof v?.name === "string" ? v.name.trim() : "";
        const vSku = typeof v?.sku === "string" ? v.sku.trim().toUpperCase() : "";
        const vStock = Number(v?.stock ?? 0);
        const vPrice = v?.priceCents === null || v?.priceCents === void 0 || v?.priceCents === "" ? null : Number(v.priceCents);
        if (!vName) throw new HttpError(400, "Every variant requires a name.");
        if (!/^[A-Z0-9-]{2,40}$/.test(vSku)) {
          throw new HttpError(
            400,
            `Variant SKU "${vSku}" must be 2-40 alphanumeric/hyphen characters.`
          );
        }
        if (seenSkus.has(vSku)) {
          throw new HttpError(400, `Duplicate variant SKU "${vSku}" in form.`);
        }
        seenSkus.add(vSku);
        if (!Number.isInteger(vStock) || vStock < 0) {
          throw new HttpError(400, `Stock for "${vName}" must be a non-negative integer.`);
        }
        if (vPrice !== null && (!Number.isInteger(vPrice) || vPrice < 0)) {
          throw new HttpError(400, `Price override for "${vName}" must be non-negative.`);
        }
        cleanVariants.push({ name: vName, sku: vSku, priceCents: vPrice, stock: vStock });
      }
      const now = (/* @__PURE__ */ new Date()).toISOString();
      const createdId = db.transaction(() => {
        const dupProduct = db.prepare("SELECT id FROM products WHERE sku = ?").get(sku);
        if (dupProduct) {
          throw new HttpError(409, `A product with SKU "${sku}" already exists.`);
        }
        const pRes = db.prepare(
          `INSERT INTO products (name, sku, category, short_description, description, tags, seo_keywords, price_cents, low_stock_limit, image_url, archived, created_by, updated_by, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?)`
        ).run(
          name,
          sku,
          category,
          shortDescription,
          description,
          JSON.stringify(tags),
          JSON.stringify(seoKeywords),
          priceCents,
          lowStockLimit,
          imageUrl,
          req.user.id,
          req.user.id,
          now,
          now
        );
        const productId = Number(pRes.lastInsertRowid);
        const insVar = db.prepare(
          `INSERT INTO variants (product_id, name, sku, price_cents, stock, archived, created_at)
           VALUES (?, ?, ?, ?, ?, 0, ?)`
        );
        const insMove = db.prepare(
          `INSERT INTO stock_movements (product_id, variant_id, delta, previous_stock, new_stock, reason, note, reference_order_id, user_id, user_name, created_at)
           VALUES (?, ?, ?, 0, ?, 'initial_stock', 'Product created with initial inventory', NULL, ?, ?, ?)`
        );
        for (const v of cleanVariants) {
          const dupVar = db.prepare("SELECT id FROM variants WHERE sku = ?").get(v.sku);
          if (dupVar) {
            throw new HttpError(409, `Variant SKU "${v.sku}" is already in use.`);
          }
          const vRes = insVar.run(productId, v.name, v.sku, v.priceCents, v.stock, now);
          const variantId = Number(vRes.lastInsertRowid);
          if (v.stock > 0 && req.user) {
            insMove.run(productId, variantId, v.stock, v.stock, req.user.id, req.user.name, now);
          }
        }
        logAudit(
          req.user.id,
          req.user.name,
          "product_created",
          "product",
          productId,
          `Created ${sku} (${name})`
        );
        return productId;
      })();
      res.status(201).json({ id: createdId });
    } catch (err) {
      if (err instanceof HttpError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      res.status(500).json({ error: "Failed to create product." });
    }
  });
  app.put("/api/products/:id", requireAuth, (req, res) => {
    try {
      const productId = parseIntId(req.params.id, "product id");
      const name = typeof req.body?.name === "string" ? req.body.name.trim() : "";
      const sku = typeof req.body?.sku === "string" ? req.body.sku.trim().toUpperCase() : "";
      const category = typeof req.body?.category === "string" ? req.body.category.trim() : "";
      const shortDescription = typeof req.body?.shortDescription === "string" ? req.body.shortDescription.trim() : "";
      const description = typeof req.body?.description === "string" ? req.body.description.trim() : "";
      const priceCents = Number(req.body?.priceCents);
      const lowStockLimit = Number(req.body?.lowStockLimit ?? 10);
      const imageUrl = sanitizeImageUrl(req.body?.imageUrl);
      const archived = req.body?.archived ? 1 : 0;
      const rawTags = Array.isArray(req.body?.tags) ? req.body.tags : [];
      const tags = rawTags.filter((t) => typeof t === "string" && t.trim().length > 0).map((t) => t.trim().toLowerCase()).slice(0, 10);
      const rawSeo = Array.isArray(req.body?.seoKeywords) ? req.body.seoKeywords : [];
      const seoKeywords = rawSeo.filter((k) => typeof k === "string" && k.trim().length > 0).map((k) => k.trim().toLowerCase()).slice(0, 10);
      const rawVariants = Array.isArray(req.body?.variants) ? req.body.variants : [];
      if (name.length < 2 || name.length > 140) {
        throw new HttpError(400, "Product name must be between 2 and 140 characters.");
      }
      if (!/^[A-Z0-9-]{2,32}$/.test(sku)) {
        throw new HttpError(400, "SKU must be 2-32 uppercase letters, numbers, or hyphens.");
      }
      if (!category) throw new HttpError(400, "Category is required.");
      if (!Number.isInteger(priceCents) || priceCents < 0) {
        throw new HttpError(400, "Price must be non-negative.");
      }
      if (!Number.isInteger(lowStockLimit) || lowStockLimit < 0) {
        throw new HttpError(400, "Low-stock limit must be non-negative.");
      }
      if (rawVariants.length === 0) {
        throw new HttpError(400, "At least one variant is required.");
      }
      const now = (/* @__PURE__ */ new Date()).toISOString();
      db.transaction(() => {
        const existing = db.prepare("SELECT id FROM products WHERE id = ?").get(productId);
        if (!existing) throw new HttpError(404, "Product not found.");
        const dupSku = db.prepare("SELECT id FROM products WHERE sku = ? AND id != ?").get(sku, productId);
        if (dupSku) throw new HttpError(409, `SKU "${sku}" belongs to another product.`);
        db.prepare(
          `UPDATE products
           SET name = ?, sku = ?, category = ?, short_description = ?, description = ?, tags = ?, seo_keywords = ?,
               price_cents = ?, low_stock_limit = ?, image_url = ?, archived = ?, updated_by = ?, updated_at = ?
           WHERE id = ?`
        ).run(
          name,
          sku,
          category,
          shortDescription,
          description,
          JSON.stringify(tags),
          JSON.stringify(seoKeywords),
          priceCents,
          lowStockLimit,
          imageUrl,
          archived,
          req.user.id,
          now,
          productId
        );
        const existingVariants = db.prepare("SELECT id, stock FROM variants WHERE product_id = ? AND archived = 0").all(productId);
        const existingMap = new Map(existingVariants.map((v) => [v.id, v]));
        const keptIds = /* @__PURE__ */ new Set();
        for (const v of rawVariants) {
          const vId = typeof v?.id === "number" && v.id > 0 ? v.id : null;
          const vName = typeof v?.name === "string" ? v.name.trim() : "";
          const vSku = typeof v?.sku === "string" ? v.sku.trim().toUpperCase() : "";
          const vStock = Number(v?.stock ?? 0);
          const vPrice = v?.priceCents === null || v?.priceCents === void 0 || v?.priceCents === "" ? null : Number(v.priceCents);
          if (!vName) throw new HttpError(400, "Every variant requires a name.");
          if (!/^[A-Z0-9-]{2,40}$/.test(vSku)) {
            throw new HttpError(400, `Variant SKU "${vSku}" is invalid.`);
          }
          if (!Number.isInteger(vStock) || vStock < 0) {
            throw new HttpError(400, `Stock for "${vName}" must be non-negative.`);
          }
          if (vPrice !== null && (!Number.isInteger(vPrice) || vPrice < 0)) {
            throw new HttpError(400, `Price for "${vName}" must be non-negative.`);
          }
          if (vId && existingMap.has(vId)) {
            const dupVar = db.prepare("SELECT id FROM variants WHERE sku = ? AND id != ?").get(vSku, vId);
            if (dupVar) throw new HttpError(409, `Variant SKU "${vSku}" is already in use.`);
            const prevStock = existingMap.get(vId).stock;
            db.prepare(
              "UPDATE variants SET name = ?, sku = ?, price_cents = ?, stock = ? WHERE id = ?"
            ).run(vName, vSku, vPrice, vStock, vId);
            keptIds.add(vId);
            if (vStock !== prevStock && req.user) {
              db.prepare(
                `INSERT INTO stock_movements (product_id, variant_id, delta, previous_stock, new_stock, reason, note, reference_order_id, user_id, user_name, created_at)
                 VALUES (?, ?, ?, ?, ?, 'manual_adjustment', 'Updated from product editor', NULL, ?, ?, ?)`
              ).run(
                productId,
                vId,
                vStock - prevStock,
                prevStock,
                vStock,
                req.user.id,
                req.user.name,
                now
              );
            }
          } else {
            const dupVar = db.prepare("SELECT id FROM variants WHERE sku = ?").get(vSku);
            if (dupVar) throw new HttpError(409, `Variant SKU "${vSku}" is already in use.`);
            const ins = db.prepare(
              `INSERT INTO variants (product_id, name, sku, price_cents, stock, archived, created_at)
                 VALUES (?, ?, ?, ?, ?, 0, ?)`
            ).run(productId, vName, vSku, vPrice, vStock, now);
            const newVarId = Number(ins.lastInsertRowid);
            keptIds.add(newVarId);
            if (vStock > 0 && req.user) {
              db.prepare(
                `INSERT INTO stock_movements (product_id, variant_id, delta, previous_stock, new_stock, reason, note, reference_order_id, user_id, user_name, created_at)
                 VALUES (?, ?, ?, 0, ?, 'initial_stock', 'New variant added', NULL, ?, ?, ?)`
              ).run(productId, newVarId, vStock, vStock, req.user.id, req.user.name, now);
            }
          }
        }
        for (const oldVar of existingVariants) {
          if (!keptIds.has(oldVar.id)) {
            const orderRef = db.prepare("SELECT COUNT(*) as cnt FROM order_items WHERE variant_id = ?").get(oldVar.id);
            if (orderRef.cnt > 0) {
              db.prepare("UPDATE variants SET archived = 1 WHERE id = ?").run(oldVar.id);
            } else {
              db.prepare("DELETE FROM stock_movements WHERE variant_id = ?").run(oldVar.id);
              db.prepare("DELETE FROM variants WHERE id = ?").run(oldVar.id);
            }
          }
        }
        logAudit(
          req.user.id,
          req.user.name,
          "product_updated",
          "product",
          productId,
          `Updated ${sku} (${name})`
        );
      })();
      res.json({ ok: true });
    } catch (err) {
      if (err instanceof HttpError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      res.status(500).json({ error: "Failed to update product." });
    }
  });
  app.patch(
    "/api/products/:id/archive",
    requireAuth,
    (req, res) => {
      try {
        const productId = parseIntId(req.params.id, "product id");
        const archiveFlag = req.body?.archived === false ? 0 : 1;
        const now = (/* @__PURE__ */ new Date()).toISOString();
        const product = db.prepare("SELECT id, name, sku FROM products WHERE id = ?").get(productId);
        if (!product) {
          res.status(404).json({ error: "Product not found." });
          return;
        }
        db.transaction(() => {
          db.prepare("UPDATE products SET archived = ?, updated_by = ?, updated_at = ? WHERE id = ?").run(
            archiveFlag,
            req.user.id,
            now,
            productId
          );
          db.prepare("UPDATE variants SET archived = ? WHERE product_id = ?").run(
            archiveFlag,
            productId
          );
          logAudit(
            req.user.id,
            req.user.name,
            archiveFlag ? "product_archived" : "product_restored",
            "product",
            productId,
            `${archiveFlag ? "Archived" : "Restored"} ${product.sku}`
          );
        })();
        res.json({
          archived: Boolean(archiveFlag),
          message: archiveFlag ? `"${product.name}" was archived.` : `"${product.name}" was restored to active catalog.`
        });
      } catch (err) {
        if (err instanceof HttpError) {
          res.status(err.statusCode).json({ error: err.message });
          return;
        }
        res.status(500).json({ error: "Failed to archive product." });
      }
    }
  );
  app.delete("/api/products/:id", requireAuth, (req, res) => {
    try {
      const productId = parseIntId(req.params.id, "product id");
      const result = db.transaction(() => {
        const product = db.prepare("SELECT id, name, sku, archived FROM products WHERE id = ?").get(productId);
        if (!product) {
          throw new HttpError(404, "Product not found.");
        }
        const pastOrders = db.prepare("SELECT COUNT(*) as cnt FROM order_items WHERE product_id = ?").get(productId);
        if (pastOrders.cnt > 0) {
          const now = (/* @__PURE__ */ new Date()).toISOString();
          db.prepare("UPDATE products SET archived = 1, updated_by = ?, updated_at = ? WHERE id = ?").run(
            req.user.id,
            now,
            productId
          );
          db.prepare("UPDATE variants SET archived = 1 WHERE product_id = ?").run(productId);
          logAudit(
            req.user.id,
            req.user.name,
            "product_archived",
            "product",
            productId,
            `Archived ${product.sku} instead of deleting (${pastOrders.cnt} order lines)`
          );
          return {
            archived: true,
            deleted: false,
            message: `"${product.name}" has ${pastOrders.cnt} past order line(s) and was archived instead of deleted.`
          };
        }
        db.prepare("DELETE FROM stock_movements WHERE product_id = ?").run(productId);
        db.prepare("DELETE FROM variants WHERE product_id = ?").run(productId);
        db.prepare("DELETE FROM products WHERE id = ?").run(productId);
        logAudit(
          req.user.id,
          req.user.name,
          "product_deleted",
          "product",
          productId,
          `Permanently deleted ${product.sku}`
        );
        return {
          archived: false,
          deleted: true,
          message: `"${product.name}" was permanently deleted.`
        };
      })();
      res.json(result);
    } catch (err) {
      if (err instanceof HttpError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      res.status(500).json({ error: "Failed to remove product." });
    }
  });
  const handleGetMovements = (req, res) => {
    const search = typeof req.query.search === "string" ? req.query.search.trim().toLowerCase() : "";
    const reason = typeof req.query.reason === "string" ? req.query.reason.trim() : "";
    let rows = db.prepare(
      `SELECT m.id, m.product_id as productId, m.variant_id as variantId,
                p.name as productName, v.name as variantName, v.sku as sku,
                m.delta, m.previous_stock as previousStock, m.new_stock as newStock,
                m.reason, m.note, m.reference_order_id as referenceOrderId,
                o.order_number as orderNumber, m.user_name as userName, m.created_at as createdAt
         FROM stock_movements m
         JOIN products p ON p.id = m.product_id
         JOIN variants v ON v.id = m.variant_id
         LEFT JOIN orders o ON o.id = m.reference_order_id
         ORDER BY m.created_at DESC, m.id DESC
         LIMIT 300`
    ).all();
    if (reason && reason !== "all") {
      rows = rows.filter((r) => r.reason === reason);
    }
    if (search) {
      rows = rows.filter(
        (r) => r.productName.toLowerCase().includes(search) || r.variantName.toLowerCase().includes(search) || r.sku.toLowerCase().includes(search) || r.userName.toLowerCase().includes(search) || r.note.toLowerCase().includes(search) || r.orderNumber && r.orderNumber.toLowerCase().includes(search)
      );
    }
    res.json({ movements: rows });
  };
  const handleAdjustStock = (req, res, forcePositive = false) => {
    try {
      const variantId = Number(req.body?.variantId);
      const delta = Number(req.body?.delta);
      const reason = forcePositive || req.body?.reason === "restock_received" ? "restock_received" : "manual_adjustment";
      const note = typeof req.body?.note === "string" ? req.body.note.trim() : "";
      if (!Number.isInteger(variantId) || variantId <= 0) {
        throw new HttpError(400, "Please select a valid product variant.");
      }
      if (!Number.isInteger(delta) || delta === 0) {
        throw new HttpError(400, "Adjustment quantity must be a non-zero whole number.");
      }
      if (forcePositive && delta < 0) {
        throw new HttpError(400, "Stock-in quantity must be positive.");
      }
      if (note.length < 2) {
        throw new HttpError(400, "Please include a brief note explaining this stock change.");
      }
      const result = db.transaction(() => {
        const variant = db.prepare(
          `SELECT v.id, v.product_id as productId, v.stock, v.archived, p.archived as productArchived, p.name as productName, v.name as variantName
               FROM variants v JOIN products p ON p.id = v.product_id
               WHERE v.id = ?`
        ).get(variantId);
        if (!variant) {
          throw new HttpError(404, "Variant not found.");
        }
        if (variant.archived || variant.productArchived) {
          throw new HttpError(400, "Cannot adjust stock on an archived product.");
        }
        const newStock = variant.stock + delta;
        if (newStock < 0) {
          throw new HttpError(
            400,
            `Cannot deduct ${Math.abs(delta)} units when only ${variant.stock} are in stock.`
          );
        }
        const now = (/* @__PURE__ */ new Date()).toISOString();
        db.prepare("UPDATE variants SET stock = ? WHERE id = ?").run(newStock, variantId);
        db.prepare(
          `INSERT INTO stock_movements (product_id, variant_id, delta, previous_stock, new_stock, reason, note, reference_order_id, user_id, user_name, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?)`
        ).run(
          variant.productId,
          variantId,
          delta,
          variant.stock,
          newStock,
          reason,
          note,
          req.user.id,
          req.user.name,
          now
        );
        return {
          variantId,
          previousStock: variant.stock,
          newStock
        };
      }).immediate();
      res.status(201).json(result);
    } catch (err) {
      if (err instanceof HttpError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      res.status(500).json({ error: "Failed to adjust stock." });
    }
  };
  app.get("/api/stock/movements", requireAuth, handleGetMovements);
  app.get("/api/inventory/history", requireAuth, handleGetMovements);
  app.post("/api/stock/adjust", requireAuth, (req, res) => handleAdjustStock(req, res, false));
  app.post("/api/inventory/adjust", requireAuth, (req, res) => handleAdjustStock(req, res, false));
  app.post("/api/inventory/stock-in", requireAuth, (req, res) => handleAdjustStock(req, res, true));
  app.get("/api/orders", requireAuth, (req, res) => {
    const status = typeof req.query.status === "string" ? req.query.status : "all";
    const search = typeof req.query.search === "string" ? req.query.search.trim().toLowerCase() : "";
    let orders = db.prepare(
      `SELECT o.id, o.order_number as orderNumber, o.customer_name as customerName,
                o.customer_email as customerEmail, o.customer_phone as customerPhone,
                o.shipping_address as shippingAddress,
                o.status, o.total_cents as totalCents, o.placed_at as placedAt,
                o.packed_at as packedAt, o.shipped_at as shippedAt,
                o.delivered_at as deliveredAt, o.cancelled_at as cancelledAt,
                u.name as createdByName,
                (SELECT COALESCE(SUM(quantity), 0) FROM order_items WHERE order_id = o.id) as itemCount
         FROM orders o
         LEFT JOIN users u ON u.id = o.created_by
         ORDER BY o.placed_at DESC, o.id DESC`
    ).all();
    if (status && status !== "all") {
      orders = orders.filter((o) => o.status === status);
    }
    if (search) {
      orders = orders.filter(
        (o) => o.orderNumber.toLowerCase().includes(search) || o.customerName.toLowerCase().includes(search) || o.customerEmail.toLowerCase().includes(search) || o.customerPhone.toLowerCase().includes(search)
      );
    }
    res.json({ orders });
  });
  app.get("/api/orders/:id", requireAuth, (req, res) => {
    try {
      const orderId = parseIntId(req.params.id, "order id");
      const order = db.prepare(
        `SELECT o.id, o.order_number as orderNumber, o.customer_name as customerName,
                  o.customer_email as customerEmail, o.customer_phone as customerPhone,
                  o.shipping_address as shippingAddress,
                  o.notes, o.status, o.status_history as statusHistory,
                  o.total_cents as totalCents, o.placed_at as placedAt,
                  o.packed_at as packedAt, o.shipped_at as shippedAt,
                  o.delivered_at as deliveredAt, o.cancelled_at as cancelledAt,
                  o.updated_at as updatedAt, u.name as createdByName
           FROM orders o
           LEFT JOIN users u ON u.id = o.created_by
           WHERE o.id = ?`
      ).get(orderId);
      if (!order) {
        res.status(404).json({ error: "Order not found." });
        return;
      }
      const items = db.prepare(
        `SELECT id, product_id as productId, variant_id as variantId,
                  product_name as productName, variant_name as variantName,
                  sku, quantity, unit_price_cents as unitPriceCents
           FROM order_items WHERE order_id = ?`
      ).all(orderId);
      const movements = db.prepare(
        `SELECT m.id, m.delta, m.previous_stock as previousStock, m.new_stock as newStock,
                  m.reason, m.note, m.user_name as userName, m.created_at as createdAt,
                  v.sku as sku, v.name as variantName
           FROM stock_movements m
           JOIN variants v ON v.id = m.variant_id
           WHERE m.reference_order_id = ?
           ORDER BY m.id ASC`
      ).all(orderId);
      res.json({
        order: {
          ...order,
          statusHistory: safeJsonArray(order.statusHistory)
        },
        items,
        movements
      });
    } catch (err) {
      if (err instanceof HttpError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      res.status(500).json({ error: "Failed to load order details." });
    }
  });
  app.post("/api/orders", requireAuth, (req, res) => {
    try {
      const customerName = typeof req.body?.customerName === "string" ? req.body.customerName.trim() : "";
      const customerEmail = typeof req.body?.customerEmail === "string" ? req.body.customerEmail.trim() : "";
      const customerPhone = typeof req.body?.customerPhone === "string" ? req.body.customerPhone.trim() : "";
      const shippingAddress = typeof req.body?.shippingAddress === "string" ? req.body.shippingAddress.trim() : "";
      const notes = typeof req.body?.notes === "string" ? req.body.notes.trim() : "";
      const rawItems = Array.isArray(req.body?.items) ? req.body.items : [];
      if (customerName.length < 2) {
        throw new HttpError(400, "Customer name is required.");
      }
      if (customerEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerEmail)) {
        throw new HttpError(400, "Customer email address is invalid.");
      }
      if (rawItems.length === 0) {
        throw new HttpError(400, "Add at least one item to place an order.");
      }
      const qtyByVariant = /* @__PURE__ */ new Map();
      for (const item of rawItems) {
        const variantId = Number(item?.variantId);
        const quantity = Number(item?.quantity);
        if (!Number.isInteger(variantId) || variantId <= 0) {
          throw new HttpError(400, "Invalid product variant in order.");
        }
        if (!Number.isInteger(quantity) || quantity <= 0) {
          throw new HttpError(400, "Order item quantity must be at least 1.");
        }
        qtyByVariant.set(variantId, (qtyByVariant.get(variantId) || 0) + quantity);
      }
      const created = db.transaction(() => {
        const now = (/* @__PURE__ */ new Date()).toISOString();
        const lastOrder = db.prepare("SELECT COALESCE(MAX(id), 0) as maxId FROM orders").get();
        const orderNumber = `SP-${String(1001 + lastOrder.maxId).padStart(4, "0")}`;
        let totalCents = 0;
        const preparedLines = [];
        for (const [variantId, quantity] of qtyByVariant.entries()) {
          const row = db.prepare(
            `SELECT v.id as variantId, v.product_id as productId, v.name as variantName, v.sku,
                        COALESCE(v.price_cents, p.price_cents) as unitPriceCents,
                        v.stock, v.archived as variantArchived, p.archived as productArchived,
                        p.name as productName
                 FROM variants v
                 JOIN products p ON p.id = v.product_id
                 WHERE v.id = ?`
          ).get(variantId);
          if (!row) {
            throw new HttpError(404, "One of the selected items no longer exists.");
          }
          if (row.variantArchived || row.productArchived) {
            throw new HttpError(400, `"${row.productName}" is archived and cannot be ordered.`);
          }
          const deductRes = db.prepare("UPDATE variants SET stock = stock - ? WHERE id = ? AND stock >= ?").run(quantity, variantId, quantity);
          if (deductRes.changes !== 1) {
            throw new HttpError(
              409,
              `Insufficient stock for "${row.productName} (${row.variantName})". Only ${row.stock} left in stock.`
            );
          }
          totalCents += row.unitPriceCents * quantity;
          preparedLines.push({
            productId: row.productId,
            variantId: row.variantId,
            productName: row.productName,
            variantName: row.variantName,
            sku: row.sku,
            quantity,
            unitPriceCents: row.unitPriceCents,
            previousStock: row.stock,
            newStock: row.stock - quantity
          });
        }
        const history = [
          {
            status: "placed",
            changedAt: now,
            changedBy: req.user.name,
            note: "Order created and stock reserved"
          }
        ];
        const orderRes = db.prepare(
          `INSERT INTO orders (order_number, customer_name, customer_email, customer_phone, shipping_address, notes, status, status_history, total_cents, created_by, placed_at, updated_at)
               VALUES (?, ?, ?, ?, ?, ?, 'placed', ?, ?, ?, ?, ?)`
        ).run(
          orderNumber,
          customerName,
          customerEmail,
          customerPhone,
          shippingAddress,
          notes,
          JSON.stringify(history),
          totalCents,
          req.user.id,
          now,
          now
        );
        const orderId = Number(orderRes.lastInsertRowid);
        const insItem = db.prepare(
          `INSERT INTO order_items (order_id, product_id, variant_id, product_name, variant_name, sku, quantity, unit_price_cents)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        );
        const insMove = db.prepare(
          `INSERT INTO stock_movements (product_id, variant_id, delta, previous_stock, new_stock, reason, note, reference_order_id, user_id, user_name, created_at)
             VALUES (?, ?, ?, ?, ?, 'order_placed', ?, ?, ?, ?, ?)`
        );
        for (const line of preparedLines) {
          insItem.run(
            orderId,
            line.productId,
            line.variantId,
            line.productName,
            line.variantName,
            line.sku,
            line.quantity,
            line.unitPriceCents
          );
          insMove.run(
            line.productId,
            line.variantId,
            -line.quantity,
            line.previousStock,
            line.newStock,
            `Order ${orderNumber}`,
            orderId,
            req.user.id,
            req.user.name,
            now
          );
        }
        return { id: orderId, orderNumber, totalCents };
      }).immediate();
      res.status(201).json(created);
    } catch (err) {
      if (err instanceof HttpError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      res.status(500).json({ error: "Failed to place order." });
    }
  });
  const handleOrderStatusUpdate = (req, res, forcedStatus) => {
    try {
      const orderId = parseIntId(req.params.id, "order id");
      const nextStatus = forcedStatus ?? (typeof req.body?.status === "string" ? req.body.status : "");
      if (!["placed", "packed", "shipped", "delivered", "cancelled"].includes(nextStatus)) {
        throw new HttpError(400, "Invalid order status.");
      }
      const result = db.transaction(() => {
        const order = db.prepare(
          "SELECT id, order_number as orderNumber, status, status_history as statusHistory FROM orders WHERE id = ?"
        ).get(orderId);
        if (!order) {
          throw new HttpError(404, "Order not found.");
        }
        if (order.status === "cancelled" && nextStatus === "cancelled") {
          throw new HttpError(400, "This order is already cancelled.");
        }
        if (nextStatus === "cancelled" && (order.status === "shipped" || order.status === "delivered")) {
          throw new HttpError(400, "Shipped or delivered orders cannot be cancelled.");
        }
        const allowed = ALLOWED_ORDER_TRANSITIONS[order.status] || [];
        if (!allowed.includes(nextStatus)) {
          throw new HttpError(
            400,
            `Cannot change order status from "${order.status}" to "${nextStatus}".`
          );
        }
        const now = (/* @__PURE__ */ new Date()).toISOString();
        const history = safeJsonArray(order.statusHistory);
        history.push({
          status: nextStatus,
          changedAt: now,
          changedBy: req.user.name,
          note: nextStatus === "cancelled" ? "Order cancelled and stock returned" : `Marked as ${nextStatus}`
        });
        if (nextStatus === "cancelled") {
          const cancelUpdate = db.prepare(
            `UPDATE orders
                 SET status = 'cancelled', status_history = ?, cancelled_at = ?, updated_at = ?
                 WHERE id = ? AND status IN ('placed', 'packed')`
          ).run(JSON.stringify(history), now, now, orderId);
          if (cancelUpdate.changes !== 1) {
            throw new HttpError(
              409,
              "Order status changed concurrently and could not be cancelled."
            );
          }
          const items = db.prepare(
            "SELECT product_id as productId, variant_id as variantId, quantity FROM order_items WHERE order_id = ?"
          ).all(orderId);
          const getVar = db.prepare("SELECT stock FROM variants WHERE id = ?");
          const restoreVar = db.prepare("UPDATE variants SET stock = stock + ? WHERE id = ?");
          const insMove = db.prepare(
            `INSERT INTO stock_movements (product_id, variant_id, delta, previous_stock, new_stock, reason, note, reference_order_id, user_id, user_name, created_at)
               VALUES (?, ?, ?, ?, ?, 'order_cancelled', ?, ?, ?, ?, ?)`
          );
          for (const item of items) {
            const cur = getVar.get(item.variantId);
            const prevStock = cur?.stock ?? 0;
            const newStock = prevStock + item.quantity;
            restoreVar.run(item.quantity, item.variantId);
            insMove.run(
              item.productId,
              item.variantId,
              item.quantity,
              prevStock,
              newStock,
              `Returned from cancelled ${order.orderNumber}`,
              orderId,
              req.user.id,
              req.user.name,
              now
            );
          }
        } else {
          const timestampCol = nextStatus === "packed" ? "packed_at" : nextStatus === "shipped" ? "shipped_at" : "delivered_at";
          db.prepare(
            `UPDATE orders SET status = ?, status_history = ?, ${timestampCol} = ?, updated_at = ? WHERE id = ?`
          ).run(nextStatus, JSON.stringify(history), now, now, orderId);
        }
        return { ok: true, status: nextStatus };
      }).immediate();
      res.json(result);
    } catch (err) {
      if (err instanceof HttpError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      res.status(500).json({ error: "Failed to update order status." });
    }
  };
  app.patch(
    "/api/orders/:id/status",
    requireAuth,
    (req, res) => handleOrderStatusUpdate(req, res)
  );
  app.post(
    "/api/orders/:id/cancel",
    requireAuth,
    (req, res) => handleOrderStatusUpdate(req, res, "cancelled")
  );
  const handleDashboard = (_req, res) => {
    const todayPrefix = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
    const catalogRow = db.prepare(
      `SELECT
           (SELECT COUNT(*) FROM products WHERE archived = 0) as totalProducts,
           (SELECT COALESCE(SUM(v.stock), 0) FROM variants v JOIN products p ON p.id = v.product_id WHERE p.archived = 0 AND v.archived = 0) as totalStockUnits`
    ).get();
    const todaySummary = db.prepare(
      `SELECT
           COALESCE(SUM(CASE WHEN status != 'cancelled' THEN total_cents ELSE 0 END), 0) as dailySalesCents,
           COUNT(CASE WHEN status != 'cancelled' THEN 1 END) as todayOrderCount
         FROM orders
         WHERE substr(placed_at, 1, 10) = ?`
    ).get(todayPrefix);
    const orderCounts = db.prepare(
      `SELECT
           COUNT(*) as totalOrders,
           COUNT(CASE WHEN status IN ('placed', 'packed') THEN 1 END) as pendingCount
         FROM orders`
    ).get();
    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1e3).toISOString();
    const revenue30dRow = db.prepare(
      `SELECT COALESCE(SUM(total_cents), 0) as revenue30dCents, COUNT(*) as orders30dCount
         FROM orders
         WHERE status != 'cancelled' AND placed_at >= ?`
    ).get(thirtyDaysAgo);
    const dailyRows = db.prepare(
      `SELECT substr(placed_at, 1, 10) as day,
                COALESCE(SUM(CASE WHEN status != 'cancelled' THEN total_cents ELSE 0 END), 0) as salesCents,
                COUNT(CASE WHEN status != 'cancelled' THEN 1 END) as orderCount
         FROM orders
         WHERE placed_at >= ?
         GROUP BY day
         ORDER BY day ASC`
    ).all(new Date(Date.now() - 13 * 24 * 60 * 60 * 1e3).toISOString().slice(0, 10));
    const dailyMap = new Map(dailyRows.map((r) => [r.day, r]));
    const salesSeries = [];
    for (let i = 13; i >= 0; i--) {
      const d = new Date(Date.now() - i * 24 * 60 * 60 * 1e3);
      const isoDay = d.toISOString().slice(0, 10);
      const hit = dailyMap.get(isoDay);
      salesSeries.push({
        day: isoDay,
        label: d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" }),
        salesCents: hit?.salesCents ?? 0,
        orderCount: hit?.orderCount ?? 0
      });
    }
    const weeklyRows = db.prepare(
      `SELECT strftime('%Y-W%W', placed_at) as weekKey,
                COALESCE(SUM(CASE WHEN status != 'cancelled' THEN total_cents ELSE 0 END), 0) as salesCents,
                COUNT(CASE WHEN status != 'cancelled' THEN 1 END) as orderCount
         FROM orders
         WHERE placed_at >= datetime('now', '-56 days')
         GROUP BY weekKey
         ORDER BY weekKey ASC`
    ).all();
    const weeklySeries = weeklyRows.map((w) => ({
      day: w.weekKey,
      label: w.weekKey,
      salesCents: w.salesCents,
      orderCount: w.orderCount
    }));
    const monthlyRows = db.prepare(
      `SELECT substr(placed_at, 1, 7) as monthKey,
                COALESCE(SUM(CASE WHEN status != 'cancelled' THEN total_cents ELSE 0 END), 0) as salesCents,
                COUNT(CASE WHEN status != 'cancelled' THEN 1 END) as orderCount
         FROM orders
         WHERE placed_at >= datetime('now', '-180 days')
         GROUP BY monthKey
         ORDER BY monthKey ASC`
    ).all();
    const monthlySeries = monthlyRows.map((m) => ({
      day: m.monthKey,
      label: m.monthKey,
      salesCents: m.salesCents,
      orderCount: m.orderCount
    }));
    const topProducts = db.prepare(
      `SELECT oi.product_id as productId, p.name, p.sku, p.category, p.image_url as imageUrl,
                SUM(oi.quantity) as unitsSold,
                SUM(oi.quantity * oi.unit_price_cents) as revenueCents
         FROM order_items oi
         JOIN orders o ON o.id = oi.order_id
         JOIN products p ON p.id = oi.product_id
         WHERE o.status != 'cancelled' AND o.placed_at >= ?
         GROUP BY oi.product_id
         ORDER BY revenueCents DESC
         LIMIT 5`
    ).all(thirtyDaysAgo);
    const lowStockProducts = db.prepare(
      `SELECT p.id, p.name, p.sku, p.category, p.low_stock_limit as lowStockLimit,
                COALESCE(SUM(v.stock), 0) as totalStock
         FROM products p
         LEFT JOIN variants v ON v.product_id = p.id AND v.archived = 0
         WHERE p.archived = 0
         GROUP BY p.id
         HAVING totalStock <= p.low_stock_limit
         ORDER BY totalStock ASC, p.name ASC`
    ).all();
    const inventoryOverview = db.prepare(
      `SELECT p.category,
                COUNT(DISTINCT p.id) as productCount,
                COALESCE(SUM(v.stock), 0) as totalUnits
         FROM products p
         LEFT JOIN variants v ON v.product_id = p.id AND v.archived = 0
         WHERE p.archived = 0
         GROUP BY p.category
         ORDER BY totalUnits DESC`
    ).all();
    const recentOrders = db.prepare(
      `SELECT id, order_number as orderNumber, customer_name as customerName,
                status, total_cents as totalCents, placed_at as placedAt
         FROM orders
         ORDER BY placed_at DESC, id DESC
         LIMIT 5`
    ).all();
    const recentMovements = db.prepare(
      `SELECT m.id, p.name as productName, v.sku, m.delta, m.reason, m.user_name as userName, m.created_at as createdAt
         FROM stock_movements m
         JOIN products p ON p.id = m.product_id
         JOIN variants v ON v.id = m.variant_id
         ORDER BY m.created_at DESC, m.id DESC
         LIMIT 5`
    ).all();
    res.json({
      kpis: {
        totalProducts: catalogRow.totalProducts,
        totalStockUnits: catalogRow.totalStockUnits,
        dailySalesCents: todaySummary.dailySalesCents,
        todayOrderCount: todaySummary.todayOrderCount,
        totalOrders: orderCounts.totalOrders,
        pendingFulfillmentCount: orderCounts.pendingCount,
        lowStockCount: lowStockProducts.length,
        revenue30dCents: revenue30dRow.revenue30dCents,
        orders30dCount: revenue30dRow.orders30dCount
      },
      salesSeries,
      weeklySeries,
      monthlySeries,
      topProducts,
      lowStockProducts: lowStockProducts.slice(0, 8),
      inventoryOverview,
      recentOrders,
      recentMovements
    });
  };
  app.get("/api/reports/dashboard", requireAuth, handleDashboard);
  app.get("/api/dashboard/summary", requireAuth, handleDashboard);
  const handleRestockAdvisor = (req, res) => {
    const rawCoverage = Number(req.query.coverageDays ?? 15);
    const coverageDays = Number.isFinite(rawCoverage) && rawCoverage >= 1 && rawCoverage <= 120 ? Math.round(rawCoverage) : 15;
    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1e3).toISOString();
    const rows = db.prepare(
      `SELECT p.id as productId, p.name, p.sku, p.category, p.low_stock_limit as lowStockLimit,
                p.price_cents as priceCents, p.image_url as imageUrl,
                COALESCE((SELECT SUM(v.stock) FROM variants v WHERE v.product_id = p.id AND v.archived = 0), 0) as currentStock,
                COALESCE((
                  SELECT SUM(oi.quantity)
                  FROM order_items oi
                  JOIN orders o ON o.id = oi.order_id
                  WHERE oi.product_id = p.id AND o.status != 'cancelled' AND o.placed_at >= ?
                ), 0) as sold30d
         FROM products p
         WHERE p.archived = 0`
    ).all(thirtyDaysAgo);
    const variants = db.prepare(
      "SELECT id, product_id as productId, name, sku, stock FROM variants WHERE archived = 0 ORDER BY stock ASC"
    ).all();
    const variantsByProduct = /* @__PURE__ */ new Map();
    for (const v of variants) {
      const list = variantsByProduct.get(v.productId) || [];
      list.push(v);
      variantsByProduct.set(v.productId, list);
    }
    const recommendations = rows.map((row) => {
      const prodVariants = variantsByProduct.get(row.productId) || [];
      const lowestVariant = prodVariants[0] || null;
      if (row.sold30d === 0) {
        return {
          ...row,
          avgDailySales: 0,
          daysLeft: null,
          targetStock: 0,
          recommendedReorderQty: 0,
          status: "insufficient_data",
          statusLabel: "Not enough sales data",
          explanation: "No non-cancelled orders in the past 30 days to establish demand velocity.",
          lowestVariant
        };
      }
      const avgDailySales = row.sold30d / 30;
      const daysLeft = Number((row.currentStock / avgDailySales).toFixed(1));
      const targetStock = Math.ceil(avgDailySales * coverageDays);
      const recommendedReorderQty = Math.max(0, targetStock - row.currentStock);
      let status;
      let statusLabel;
      if (row.currentStock === 0) {
        status = "out_of_stock";
        statusLabel = "Critical";
      } else if (daysLeft <= 5 || row.currentStock <= row.lowStockLimit) {
        status = "critical";
        statusLabel = "Critical";
      } else if (daysLeft <= coverageDays || recommendedReorderQty > 0) {
        status = "warning";
        statusLabel = "Low Stock";
      } else {
        status = "healthy";
        statusLabel = "Healthy";
      }
      const explanation = recommendedReorderQty > 0 ? `Sold ${row.sold30d} units in 30d (${avgDailySales.toFixed(2)}/day). ${row.currentStock} left (~${daysLeft}d) vs ${coverageDays}-day target of ${targetStock} units.` : `Sold ${row.sold30d} units in 30d (${avgDailySales.toFixed(2)}/day). ${row.currentStock} units covers ~${daysLeft} days (>= ${coverageDays}d target).`;
      return {
        ...row,
        avgDailySales: Number(avgDailySales.toFixed(2)),
        daysLeft,
        targetStock,
        recommendedReorderQty,
        status,
        statusLabel,
        explanation,
        lowestVariant
      };
    });
    const rank = {
      out_of_stock: 0,
      critical: 1,
      warning: 2,
      healthy: 3,
      insufficient_data: 4
    };
    recommendations.sort((a, b) => {
      const diff = (rank[a.status] ?? 9) - (rank[b.status] ?? 9);
      if (diff !== 0) return diff;
      if (a.daysLeft !== null && b.daysLeft !== null) return a.daysLeft - b.daysLeft;
      return a.name.localeCompare(b.name);
    });
    res.json({ coverageDays, recommendations });
  };
  app.get("/api/reports/restock-advisor", requireAuth, handleRestockAdvisor);
  app.get("/api/inventory/restock-advisor", requireAuth, handleRestockAdvisor);
  const handleExportOrdersCsv = (_req, res) => {
    const rows = db.prepare(
      `SELECT o.order_number as orderNumber, o.customer_name as customerName,
                o.customer_email as customerEmail, o.customer_phone as customerPhone,
                o.status, ROUND(o.total_cents / 100.0, 2) as totalDollars,
                o.placed_at as placedAt, o.packed_at as packedAt,
                o.shipped_at as shippedAt, o.delivered_at as deliveredAt,
                o.cancelled_at as cancelledAt
         FROM orders o
         ORDER BY o.placed_at DESC`
    ).all();
    const headers = [
      "Order Number",
      "Customer Name",
      "Customer Email",
      "Customer Phone",
      "Status",
      "Total (INR)",
      "Placed At",
      "Packed At",
      "Shipped At",
      "Delivered At",
      "Cancelled At"
    ];
    const lines = [
      headers.join(","),
      ...rows.map(
        (r) => [
          r.orderNumber,
          r.customerName,
          r.customerEmail,
          r.customerPhone,
          r.status,
          r.totalDollars,
          r.placedAt,
          r.packedAt,
          r.shippedAt,
          r.deliveredAt,
          r.cancelledAt
        ].map(escapeCsvCell).join(",")
      )
    ];
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", 'attachment; filename="stockpilot-orders.csv"');
    res.send(lines.join("\n"));
  };
  const handleExportStockCsv = (_req, res) => {
    const rows = db.prepare(
      `SELECT p.sku as productSku, p.name as productName, p.category,
                v.sku as variantSku, v.name as variantName, v.stock,
                p.low_stock_limit as lowStockLimit,
                ROUND(COALESCE(v.price_cents, p.price_cents) / 100.0, 2) as unitPriceDollars
         FROM variants v
         JOIN products p ON p.id = v.product_id
         WHERE p.archived = 0 AND v.archived = 0
         ORDER BY p.name ASC, v.name ASC`
    ).all();
    const headers = [
      "Product SKU",
      "Product Name",
      "Category",
      "Variant SKU",
      "Variant Name",
      "Current Stock",
      "Product Low-Stock Limit",
      "Unit Price (INR)"
    ];
    const lines = [
      headers.join(","),
      ...rows.map(
        (r) => [
          r.productSku,
          r.productName,
          r.category,
          r.variantSku,
          r.variantName,
          r.stock,
          r.lowStockLimit,
          r.unitPriceDollars
        ].map(escapeCsvCell).join(",")
      )
    ];
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", 'attachment; filename="stockpilot-stock.csv"');
    res.send(lines.join("\n"));
  };
  const handleExportLowStockCsv = (_req, res) => {
    const rows = db.prepare(
      `SELECT p.sku, p.name, p.category, p.low_stock_limit as lowStockLimit,
                COALESCE(SUM(v.stock), 0) as currentStock
         FROM products p
         LEFT JOIN variants v ON v.product_id = p.id AND v.archived = 0
         WHERE p.archived = 0
         GROUP BY p.id
         HAVING currentStock <= p.low_stock_limit
         ORDER BY currentStock ASC`
    ).all();
    const headers = ["SKU", "Product Name", "Category", "Current Stock", "Low-Stock Limit"];
    const lines = [
      headers.join(","),
      ...rows.map(
        (r) => [r.sku, r.name, r.category, r.currentStock, r.lowStockLimit].map(escapeCsvCell).join(",")
      )
    ];
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", 'attachment; filename="stockpilot-low-stock.csv"');
    res.send(lines.join("\n"));
  };
  app.get("/api/reports/export/orders", requireAuth, handleExportOrdersCsv);
  app.get("/api/reports/orders/export", requireAuth, handleExportOrdersCsv);
  app.get("/api/reports/export/stock", requireAuth, handleExportStockCsv);
  app.get("/api/reports/stock/export", requireAuth, handleExportStockCsv);
  app.get("/api/reports/low-stock/export", requireAuth, handleExportLowStockCsv);
  const handleAiDescription = async (req, res) => {
    try {
      const name = typeof req.body?.name === "string" ? req.body.name.trim() : "";
      const category = typeof req.body?.category === "string" ? req.body.category.trim() : "";
      const sku = typeof req.body?.sku === "string" ? req.body.sku.trim() : "";
      const features = typeof req.body?.features === "string" ? req.body.features.trim() : typeof req.body?.specs === "string" ? req.body.specs.trim() : "";
      const targetAudience = typeof req.body?.targetAudience === "string" ? req.body.targetAudience.trim() : "";
      const keywords = typeof req.body?.keywords === "string" ? req.body.keywords.trim() : "";
      const tone = typeof req.body?.tone === "string" ? req.body.tone.trim() : "";
      const priceDollars = typeof req.body?.priceDollars === "number" && Number.isFinite(req.body.priceDollars) ? req.body.priceDollars : void 0;
      if (name.length < 2 || name.length > 140) {
        res.status(400).json({ error: "Product name must be between 2 and 140 characters." });
        return;
      }
      const result = await generateProductCopy({
        name,
        category: category || "General Merchandise",
        sku,
        priceDollars,
        features,
        targetAudience,
        keywords,
        tone
      });
      res.json(result);
    } catch (err) {
      const statusCode = typeof err.statusCode === "number" ? err.statusCode : 502;
      const message = err instanceof Error ? err.message : "AI generator could not complete the request. You can type the description manually.";
      res.status(statusCode).json({ error: message });
    }
  };
  app.post("/api/ai/product-description", requireAuth, aiLimiter, handleAiDescription);
  app.post("/api/ai/generate-description", requireAuth, aiLimiter, handleAiDescription);
  app.post(
    "/api/ai/restock-insights",
    requireAuth,
    aiLimiter,
    async (req, res) => {
      try {
        const items = Array.isArray(req.body?.items) ? req.body.items : [];
        if (items.length === 0) {
          res.status(400).json({ error: "No active restock data available to summarize." });
          return;
        }
        const result = await generateRestockInsights(items);
        res.json(result);
      } catch (err) {
        const statusCode = typeof err.statusCode === "number" ? err.statusCode : 502;
        const message = err instanceof Error ? err.message : "AI restock briefing is temporarily unavailable.";
        res.status(statusCode).json({ error: message });
      }
    }
  );
}

// server/app.ts
var initialized = false;
function ensureDatabaseReady() {
  if (initialized) return;
  initSchema();
  seedDatabaseIfEmpty();
  initialized = true;
}
function createApiApp() {
  ensureDatabaseReady();
  const app = express();
  app.set("trust proxy", 1);
  app.get("/api/health", (_req, res) => {
    res.json({
      ok: true,
      runtime: process.env.VERCEL ? "vercel" : "node",
      dbReady: initialized,
      sessionSecretConfigured: Boolean(
        process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim().length >= 16
      ),
      aiConfigured: Boolean(
        (process.env.GEMINI_API_KEY || process.env.AI_API_KEY || "").trim() && (process.env.GEMINI_API_KEY || "").trim() !== "MY_GEMINI_API_KEY"
      )
    });
  });
  app.use(
    helmet({
      contentSecurityPolicy: false,
      frameguard: false,
      crossOriginResourcePolicy: { policy: "cross-origin" }
    })
  );
  const vercelOrigin = process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : void 0;
  const vercelProdOrigin = process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : void 0;
  const allowedOrigins = new Set(
    [
      process.env.APP_URL,
      process.env.FRONTEND_URL,
      vercelOrigin,
      vercelProdOrigin,
      "http://localhost:3000",
      "http://127.0.0.1:3000"
    ].filter((v) => Boolean(v && v.trim())).map((v) => v.trim().replace(/\/$/, ""))
  );
  app.use((req, res, next) => {
    const origin = req.get("Origin");
    const hostOrigin = req.get("Host") ? `${req.protocol}://${req.get("Host")}` : "";
    if (origin && (allowedOrigins.has(origin) || origin === hostOrigin)) {
      res.setHeader("Access-Control-Allow-Origin", origin);
      res.setHeader("Access-Control-Allow-Credentials", "true");
      res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, X-Requested-With");
      res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS");
    }
    if (req.method === "OPTIONS") {
      res.status(204).end();
      return;
    }
    next();
  });
  app.use(express.json({ limit: "8mb" }));
  registerRoutes(app);
  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "API endpoint not found." });
  });
  app.use(
    (err, _req, res, next) => {
      if (err?.type === "entity.parse.failed") {
        res.status(400).json({ error: "Invalid JSON request body." });
        return;
      }
      if (err) {
        res.status(err.status || 500).json({ error: "Unexpected server error." });
        return;
      }
      next();
    }
  );
  return app;
}

// server/vercel-entry.ts
var appInstance = null;
var initError = null;
function getApp() {
  if (appInstance) return appInstance;
  if (initError) throw initError;
  try {
    appInstance = createApiApp();
    return appInstance;
  } catch (err) {
    initError = err instanceof Error ? err : new Error(String(err));
    throw initError;
  }
}
function normalizeApiUrl(req) {
  const rawUrl = req.url || "/";
  const parsed = new URL(rawUrl, "http://localhost");
  const rewrittenPath = parsed.searchParams.get("__path");
  if (rewrittenPath !== null) {
    parsed.searchParams.delete("__path");
    const cleanPath = rewrittenPath.replace(/^\/+/, "");
    const qs = parsed.searchParams.toString();
    req.url = `/api/${cleanPath}${qs ? `?${qs}` : ""}`;
    return;
  }
  const forwardedUri = typeof req.headers["x-forwarded-uri"] === "string" && req.headers["x-forwarded-uri"] || typeof req.headers["x-original-url"] === "string" && req.headers["x-original-url"] || "";
  if (forwardedUri.startsWith("/api")) {
    req.url = forwardedUri;
    return;
  }
  if (parsed.pathname === "/api/index" || parsed.pathname === "/api/index/") {
    const qs = parsed.searchParams.toString();
    req.url = `/api/health${qs ? `?${qs}` : ""}`;
    return;
  }
  if (!parsed.pathname.startsWith("/api")) {
    req.url = `/api${rawUrl.startsWith("/") ? "" : "/"}${rawUrl}`;
  }
}
var config = {
  maxDuration: 30,
  api: {
    bodyParser: false
  }
};
function handler(req, res) {
  try {
    normalizeApiUrl(req);
    const app = getApp();
    app(req, res);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Server initialization error";
    console.error("StockPilot Vercel API error:", message);
    res.statusCode = 500;
    res.setHeader("Content-Type", "application/json");
    res.end(
      JSON.stringify({
        error: "Backend API failed to initialize on Vercel.",
        detail: message
      })
    );
  }
}
export {
  config,
  handler as default
};
