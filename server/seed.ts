import { db, hashPassword } from './db.ts';

interface SeedProductSpec {
  name: string;
  sku: string;
  category: string;
  priceCents: number;
  lowStockLimit: number;
  imageUrl: string;
  description: string;
  tags: string[];
  variants: Array<{ name: string; skuSuffix: string; stock: number; priceCents?: number }>;
  velocityProfile: 'high' | 'medium' | 'low' | 'zero';
}

const SEED_PRODUCTS: SeedProductSpec[] = [
  {
    name: 'Aethel Studio Wireless Headphones',
    sku: 'AUD-101',
    category: 'Audio & Tech',
    priceCents: 24900,
    lowStockLimit: 12,
    imageUrl: '/src/assets/images/prod_audio_headphones_1797606974258.jpg',
    description: 'Closed-back wireless over-ear headphones with 40mm dynamic drivers, active noise isolation, and 38-hour USB-C battery life.',
    tags: ['wireless', 'anc', 'audio', 'studio'],
    variants: [
      { name: 'Matte Charcoal', skuSuffix: 'CHR', stock: 6 },
      { name: 'Warm Silver', skuSuffix: 'SLV', stock: 3 },
    ],
    velocityProfile: 'high',
  },
  {
    name: 'Stagg Matte Gooseneck Kettle',
    sku: 'KIT-201',
    category: 'Kitchen & Brew',
    priceCents: 16500,
    lowStockLimit: 10,
    imageUrl: '/src/assets/images/prod_ceramic_kettle_1797606974304.jpg',
    description: 'Precision variable-temperature electric pour-over kettle with walnut handle and PID temperature hold.',
    tags: ['kettle', 'pour-over', 'coffee', 'kitchen'],
    variants: [
      { name: 'Matte White / Walnut', skuSuffix: 'WHT', stock: 5 },
      { name: 'Matte Black / Walnut', skuSuffix: 'BLK', stock: 14 },
    ],
    velocityProfile: 'high',
  },
  {
    name: 'Keycraft 65% Aluminum Keyboard',
    sku: 'WRK-301',
    category: 'Workspace',
    priceCents: 18900,
    lowStockLimit: 8,
    imageUrl: '/src/assets/images/prod_mech_keyboard_1797606976501.jpg',
    description: 'CNC anodized aluminum 65% mechanical keyboard with gasket mount, hot-swappable switches, and PBT dye-sub keycaps.',
    tags: ['keyboard', 'mechanical', 'aluminum', 'desk'],
    variants: [
      { name: 'Tactile Brown', skuSuffix: 'BRN', stock: 4 },
      { name: 'Linear Red', skuSuffix: 'RED', stock: 16 },
    ],
    velocityProfile: 'high',
  },
  {
    name: 'Northline Waxed Canvas Daypack',
    sku: 'BAG-401',
    category: 'Carry & Travel',
    priceCents: 19500,
    lowStockLimit: 8,
    imageUrl: '/src/assets/images/prod_leather_pack_1797606974752.jpg',
    description: '22L commuter daypack built from weather-resistant waxed cotton canvas and full-grain vegetable-tanned leather trim.',
    tags: ['backpack', 'canvas', 'commuter', 'leather'],
    variants: [
      { name: 'Olive / Saddle Tan', skuSuffix: 'OLV', stock: 11 },
      { name: 'Slate / Espresso', skuSuffix: 'SLT', stock: 4 },
    ],
    velocityProfile: 'medium',
  },
  {
    name: 'Lumen Articulated LED Task Lamp',
    sku: 'LGT-501',
    category: 'Lighting',
    priceCents: 14200,
    lowStockLimit: 10,
    imageUrl: '/src/assets/images/prod_desk_lamp_1797606976398.jpg',
    description: 'Brushed aluminum architectural desk lamp featuring 95+ CRI dimming and dual-axis counterbalanced joints.',
    tags: ['lamp', 'led', 'aluminum', 'lighting'],
    variants: [
      { name: 'Brushed Silver', skuSuffix: 'SLV', stock: 19 },
    ],
    velocityProfile: 'medium',
  },
  {
    name: 'Equilibrium Insulated Flask 532ml',
    sku: 'DRK-601',
    category: 'Drinkware & Home',
    priceCents: 3800,
    lowStockLimit: 20,
    imageUrl: '/src/assets/images/prod_insulated_flask_1797606976559.jpg',
    description: 'Double-wall vacuum-insulated 18/8 stainless steel bottle keeping beverages cold for 24 hours or hot for 12 hours.',
    tags: ['bottle', 'insulated', 'stainless', 'travel'],
    variants: [
      { name: 'Sage Matte', skuSuffix: 'SAG', stock: 12 },
      { name: 'Stone White', skuSuffix: 'STN', stock: 28 },
    ],
    velocityProfile: 'high',
  },
  {
    name: 'Solis USB-C Condenser Mic',
    sku: 'AUD-102',
    category: 'Audio & Tech',
    priceCents: 12900,
    lowStockLimit: 10,
    imageUrl: '',
    description: 'Cardioid desktop condenser microphone with built-in pop filter, gain dial, and zero-latency headphone monitoring.',
    tags: ['microphone', 'usb-c', 'podcast', 'audio'],
    variants: [{ name: 'Matte Black', skuSuffix: 'BLK', stock: 0 }],
    velocityProfile: 'high',
  },
  {
    name: 'Vektor GaN 100W Charging Dock',
    sku: 'AUD-103',
    category: 'Audio & Tech',
    priceCents: 7900,
    lowStockLimit: 15,
    imageUrl: '',
    description: 'Four-port GaN desktop power station delivering 100W USB-C PD fast charging across laptops and mobile gear.',
    tags: ['charger', 'gan', 'usb-c', 'power'],
    variants: [{ name: 'Space Gray', skuSuffix: 'GRY', stock: 34 }],
    velocityProfile: 'medium',
  },
  {
    name: 'Pulse Braided Thunderbolt 4 Cable',
    sku: 'AUD-104',
    category: 'Audio & Tech',
    priceCents: 3400,
    lowStockLimit: 25,
    imageUrl: '',
    description: '1.5m braided 40Gbps Thunderbolt 4 and 240W charging cable with anodized aluminum connectors.',
    tags: ['cable', 'thunderbolt', 'usb-c'],
    variants: [{ name: '1.5m Obsidian', skuSuffix: '15M', stock: 18 }],
    velocityProfile: 'high',
  },
  {
    name: 'Kanso Ceramic Pour-Over Dripper',
    sku: 'KIT-202',
    category: 'Kitchen & Brew',
    priceCents: 4200,
    lowStockLimit: 12,
    imageUrl: '',
    description: 'Kiln-fired stoneware V60 dripper with spiral interior ribs for balanced extraction and thermal stability.',
    tags: ['dripper', 'ceramic', 'coffee'],
    variants: [
      { name: 'Speckled Cream', skuSuffix: 'CRM', stock: 22 },
      { name: 'Basalt Gray', skuSuffix: 'BAS', stock: 9 },
    ],
    velocityProfile: 'medium',
  },
  {
    name: 'Tare Digital Espresso Scale',
    sku: 'KIT-203',
    category: 'Kitchen & Brew',
    priceCents: 6800,
    lowStockLimit: 10,
    imageUrl: '',
    description: '0.1g precision waterproof brew scale with auto-timer, flow-rate readout, and USB-C rechargeable battery.',
    tags: ['scale', 'espresso', 'barista'],
    variants: [{ name: 'Matte Black', skuSuffix: 'BLK', stock: 7 }],
    velocityProfile: 'high',
  },
  {
    name: 'Burr Hand Coffee Grinder',
    sku: 'KIT-204',
    category: 'Kitchen & Brew',
    priceCents: 11500,
    lowStockLimit: 8,
    imageUrl: '',
    description: 'CNC stainless steel 38mm conical burr manual grinder with 40 stepped click settings.',
    tags: ['grinder', 'coffee', 'manual'],
    variants: [{ name: 'Gunmetal', skuSuffix: 'GUN', stock: 14 }],
    velocityProfile: 'low',
  },
  {
    name: 'Double-Wall Glass Espresso Cups (Set of 2)',
    sku: 'KIT-205',
    category: 'Kitchen & Brew',
    priceCents: 2800,
    lowStockLimit: 16,
    imageUrl: '',
    description: 'Hand-blown borosilicate double-wall 90ml espresso glasses engineered to stay cool to the touch.',
    tags: ['glassware', 'espresso', 'cups'],
    variants: [{ name: 'Clear 90ml Pair', skuSuffix: 'CLR', stock: 41 }],
    velocityProfile: 'medium',
  },
  {
    name: 'Walnut Monitor Riser Shelf',
    sku: 'WRK-302',
    category: 'Workspace',
    priceCents: 13800,
    lowStockLimit: 8,
    imageUrl: '',
    description: 'Solid American walnut desk shelf with powder-coated steel legs and integrated under-shelf tray.',
    tags: ['desk', 'walnut', 'monitor-stand', 'ergonomic'],
    variants: [
      { name: '42-inch Standard', skuSuffix: '42I', stock: 6 },
      { name: '32-inch Compact', skuSuffix: '32I', stock: 12 },
    ],
    velocityProfile: 'medium',
  },
  {
    name: 'Merino Wool Felt Desk Mat',
    sku: 'WRK-303',
    category: 'Workspace',
    priceCents: 5400,
    lowStockLimit: 14,
    imageUrl: '',
    description: '4mm thick German merino wool desk pad offering acoustic dampening and smooth mouse tracking.',
    tags: ['desk-mat', 'wool', 'workspace'],
    variants: [
      { name: 'Anthracite Large', skuSuffix: 'ANT', stock: 26 },
      { name: 'Heather Gray Large', skuSuffix: 'HTR', stock: 19 },
    ],
    velocityProfile: 'medium',
  },
  {
    name: 'Machined Aluminum Pen & Tray Set',
    sku: 'WRK-304',
    category: 'Workspace',
    priceCents: 6200,
    lowStockLimit: 10,
    imageUrl: '',
    description: 'Bead-blasted aluminum rollerball pen paired with a weighted single-slot desktop tray.',
    tags: ['stationery', 'pen', 'aluminum'],
    variants: [{ name: 'Silver Anodized', skuSuffix: 'SLV', stock: 15 }],
    velocityProfile: 'zero',
  },
  {
    name: 'Arc Laptop Stand Vertical Dock',
    sku: 'WRK-305',
    category: 'Workspace',
    priceCents: 4900,
    lowStockLimit: 12,
    imageUrl: '',
    description: 'Weighted anodized aluminum vertical cradle with silicone lining for 13-inch to 16-inch laptops.',
    tags: ['laptop-stand', 'dock', 'aluminum'],
    variants: [{ name: 'Space Gray', skuSuffix: 'GRY', stock: 29 }],
    velocityProfile: 'low',
  },
  {
    name: 'Grid Leather Cable Organizer',
    sku: 'BAG-402',
    category: 'Carry & Travel',
    priceCents: 4600,
    lowStockLimit: 15,
    imageUrl: '',
    description: 'Zippered tech pouch with elastic loops, SD card pockets, and flat-lay clamshell opening.',
    tags: ['pouch', 'travel', 'organizer'],
    variants: [
      { name: 'Pebbled Black', skuSuffix: 'BLK', stock: 8 },
      { name: 'Cognac Tan', skuSuffix: 'TAN', stock: 13 },
    ],
    velocityProfile: 'medium',
  },
  {
    name: 'Transit Ripstop Sling Bag 5L',
    sku: 'BAG-403',
    category: 'Carry & Travel',
    priceCents: 8400,
    lowStockLimit: 10,
    imageUrl: '',
    description: 'Lightweight 210D recycled ripstop crossbody sling with magnetic Fidlock buckle and weatherproof zip.',
    tags: ['sling', 'ripstop', 'travel'],
    variants: [{ name: 'Storm Navy', skuSuffix: 'NVY', stock: 17 }],
    velocityProfile: 'low',
  },
  {
    name: 'Passport & Boarding Wallet',
    sku: 'BAG-404',
    category: 'Carry & Travel',
    priceCents: 5800,
    lowStockLimit: 10,
    imageUrl: '',
    description: 'Slim RFID-shielded travel wallet holding two passports, four cards, and a micro travel pen.',
    tags: ['wallet', 'passport', 'travel'],
    variants: [{ name: 'Chestnut Leather', skuSuffix: 'CHS', stock: 21 }],
    velocityProfile: 'zero',
  },
  {
    name: 'Aero Compression Packing Cubes (3-Pack)',
    sku: 'BAG-405',
    category: 'Carry & Travel',
    priceCents: 5200,
    lowStockLimit: 12,
    imageUrl: '',
    description: 'Breathable ripstop nylon compression packing cubes with dual expansion gussets for carry-on luggage.',
    tags: ['packing-cubes', 'luggage', 'travel'],
    variants: [{ name: 'Slate Set', skuSuffix: 'SLT', stock: 9 }],
    velocityProfile: 'medium',
  },
  {
    name: 'Halo Monitor Light Bar',
    sku: 'LGT-502',
    category: 'Lighting',
    priceCents: 9800,
    lowStockLimit: 10,
    imageUrl: '',
    description: 'Asymmetric optical monitor lamp that illuminates the desk without screen glare, controlled via wireless puck.',
    tags: ['monitor-light', 'lighting', 'desk'],
    variants: [{ name: 'Matte Black', skuSuffix: 'BLK', stock: 5 }],
    velocityProfile: 'high',
  },
  {
    name: 'Amber Glass Portable Table Lantern',
    sku: 'LGT-503',
    category: 'Lighting',
    priceCents: 11200,
    lowStockLimit: 8,
    imageUrl: '',
    description: 'Cordless warm-glow 2200K table lamp with smoked glass diffuser and 24-hour battery life.',
    tags: ['lantern', 'cordless', 'ambient'],
    variants: [{ name: 'Smoked Amber', skuSuffix: 'AMB', stock: 16 }],
    velocityProfile: 'low',
  },
  {
    name: 'Linear Magnetic Under-Shelf Strip',
    sku: 'LGT-504',
    category: 'Lighting',
    priceCents: 4400,
    lowStockLimit: 12,
    imageUrl: '',
    description: 'Motion-activated 40cm warm-white LED bar with USB-C charging and magnetic mounting brackets.',
    tags: ['led-strip', 'lighting', 'magnetic'],
    variants: [{ name: '40cm Warm White', skuSuffix: '40W', stock: 24 }],
    velocityProfile: 'low',
  },
  {
    name: 'Stoneware Everyday Mug 350ml',
    sku: 'DRK-602',
    category: 'Drinkware & Home',
    priceCents: 2400,
    lowStockLimit: 20,
    imageUrl: '',
    description: 'Wheel-thrown feel ceramic mug finished in a matte mineral glaze, dishwasher and microwave safe.',
    tags: ['mug', 'ceramic', 'home'],
    variants: [
      { name: 'Oatmeal', skuSuffix: 'OAT', stock: 32 },
      { name: 'Charcoal', skuSuffix: 'CHR', stock: 14 },
    ],
    velocityProfile: 'medium',
  },
  {
    name: 'Linen & Cork Coaster Set (4-Pack)',
    sku: 'DRK-603',
    category: 'Drinkware & Home',
    priceCents: 2200,
    lowStockLimit: 15,
    imageUrl: '',
    description: 'Four absorbent Portuguese cork coasters wrapped in natural Belgian linen.',
    tags: ['coasters', 'cork', 'home'],
    variants: [{ name: 'Natural Linen', skuSuffix: 'NAT', stock: 45 }],
    velocityProfile: 'low',
  },
  {
    name: 'Nomad Insulated Tumbler 355ml',
    sku: 'DRK-604',
    category: 'Drinkware & Home',
    priceCents: 3200,
    lowStockLimit: 18,
    imageUrl: '',
    description: 'Ceramic-lined stainless coffee tumbler designed to eliminate metallic aftertaste while commuting.',
    tags: ['tumbler', 'coffee', 'travel'],
    variants: [
      { name: 'Sandstone', skuSuffix: 'SND', stock: 8 },
      { name: 'Forest', skuSuffix: 'FOR', stock: 19 },
    ],
    velocityProfile: 'high',
  },
  {
    name: 'Cedar & Vetiver Soy Candle 220g',
    sku: 'DRK-605',
    category: 'Drinkware & Home',
    priceCents: 3600,
    lowStockLimit: 12,
    imageUrl: '',
    description: 'Hand-poured botanical soy wax candle in reusable smoked glass vessel with 50-hour burn time.',
    tags: ['candle', 'home', 'soy'],
    variants: [{ name: '220g Glass Jar', skuSuffix: '220', stock: 27 }],
    velocityProfile: 'low',
  },
  {
    name: 'AcoustiFelt Acoustic Wall Tiles (6-Pack)',
    sku: 'WRK-306',
    category: 'Workspace',
    priceCents: 7400,
    lowStockLimit: 10,
    imageUrl: '',
    description: 'Beveled recycled PET acoustic wall panels engineered to reduce room echo during calls.',
    tags: ['acoustic', 'studio', 'office'],
    variants: [{ name: 'Warm Gray', skuSuffix: 'GRY', stock: 11 }],
    velocityProfile: 'zero',
  },
  {
    name: 'Precision Screwdriver & Bit Kit',
    sku: 'WRK-307',
    category: 'Workspace',
    priceCents: 4500,
    lowStockLimit: 10,
    imageUrl: '',
    description: '24-piece S2 steel magnetic precision bit set housed in an anodized aluminum slide case.',
    tags: ['tools', 'repair', 'precision'],
    variants: [{ name: '24-Bit Slate', skuSuffix: '24B', stock: 23 }],
    velocityProfile: 'medium',
  },
  {
    name: 'Cold Brew Glass Carafe 1L',
    sku: 'KIT-206',
    category: 'Kitchen & Brew',
    priceCents: 4800,
    lowStockLimit: 10,
    imageUrl: '',
    description: 'Borosilicate 1-liter cold brew maker with laser-etched stainless steel mesh filter.',
    tags: ['cold-brew', 'carafe', 'coffee'],
    variants: [{ name: '1L Borosilicate', skuSuffix: '1L', stock: 15 }],
    velocityProfile: 'low',
  },
  {
    name: 'MagMount Aluminum Phone Dock',
    sku: 'AUD-105',
    category: 'Audio & Tech',
    priceCents: 5600,
    lowStockLimit: 12,
    imageUrl: '',
    description: 'Weighted desktop magnetic phone stand with 15W Qi2 wireless charging coil and braided USB-C lead.',
    tags: ['charger', 'qi2', 'stand'],
    variants: [{ name: 'Matte Titanium', skuSuffix: 'TIT', stock: 4 }],
    velocityProfile: 'high',
  },
];

const CUSTOMERS = [
  { name: 'Clara Hendricks', email: 'clara.h@northstar.co', addr: '418 Pine St, Seattle, WA 98101' },
  { name: 'Devon Patel', email: 'devon@atelierstudio.io', addr: '92 Mercer St, New York, NY 10012' },
  { name: 'Sora Takahashi', email: 'sora.t@kurodesign.jp', addr: '1405 Pearl St, Boulder, CO 80302' },
  { name: 'Liam OConnor', email: 'liam@harborworks.com', addr: '275 Congress St, Portland, ME 04101' },
  { name: 'Hannah Lindqvist', email: 'hannah@fika-collective.org', addr: '880 Harrison St, San Francisco, CA 94107' },
  { name: 'Mateo Rivera', email: 'mrivera@verdearch.com', addr: '601 Congress Ave, Austin, TX 78701' },
  { name: 'Nadia Kowalski', email: 'nadia@craftpress.co', addr: '214 N Fulton St, Chicago, IL 60661' },
  { name: 'Owen Brooks', email: 'owen.brooks@foundry.dev', addr: '77 Summer St, Boston, MA 02110' },
];

function daysAgoIso(daysAgo: number, hourOffset = 10): string {
  const d = new Date(Date.now() - daysAgo * 24 * 60 * 60 * 1000);
  d.setUTCHours(hourOffset, Math.floor((daysAgo * 17) % 55), 0, 0);
  return d.toISOString();
}

export function seedDatabaseIfEmpty(): void {
  const userCount = db.prepare('SELECT COUNT(*) as cnt FROM users').get() as { cnt: number };
  if (userCount.cnt > 0) return;

  const adminPassword = process.env.DEMO_ADMIN_PASSWORD || 'AdminPass123!';
  const staffPassword = process.env.DEMO_STAFF_PASSWORD || 'StaffPass123!';
  const now = new Date().toISOString();

  const runSeed = db.transaction(() => {
    const insertUser = db.prepare(
      'INSERT INTO users (name, email, password_hash, role, active, created_at) VALUES (?, ?, ?, ?, 1, ?)',
    );

    const adminInfo = insertUser.run(
      'Elena Vance',
      'admin@stockpilot.demo',
      hashPassword(adminPassword),
      'admin',
      daysAgoIso(45),
    );
    const staff1Info = insertUser.run(
      'Marcus Cole',
      'staff@stockpilot.demo',
      hashPassword(staffPassword),
      'staff',
      daysAgoIso(40),
    );
    const staff2Info = insertUser.run(
      'Maya Lin',
      'maya@stockpilot.demo',
      hashPassword(staffPassword),
      'staff',
      daysAgoIso(32),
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

    interface SeededVariantRef {
      productId: number;
      variantId: number;
      productName: string;
      variantName: string;
      sku: string;
      priceCents: number;
      velocityProfile: 'high' | 'medium' | 'low' | 'zero';
    }

    const activeVariants: SeededVariantRef[] = [];

    const toInrPaise = (baseVal: number): number =>
      Math.max(19900, Math.round((baseVal * 80) / 10000) * 10000);

    for (let i = 0; i < SEED_PRODUCTS.length; i++) {
      const p = SEED_PRODUCTS[i];
      const created = daysAgoIso(45 - (i % 10));
      const shortDesc = p.description.split('.')[0] + '.';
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
        created,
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
            'initial_stock',
            'Opening catalog inventory seed',
            null,
            adminId,
            'Elena Vance',
            created,
          );
        }

        activeVariants.push({
          productId,
          variantId,
          productName: p.name,
          variantName: v.name,
          sku: vSku,
          priceCents: vPrice,
          velocityProfile: p.velocityProfile,
        });
      }
    }

    const highPool = activeVariants.filter((v) => v.velocityProfile === 'high');
    const medPool = activeVariants.filter((v) => v.velocityProfile === 'medium');
    const lowPool = activeVariants.filter((v) => v.velocityProfile === 'low');

    const insertOrder = db.prepare(`
      INSERT INTO orders (order_number, customer_name, customer_email, customer_phone, shipping_address, notes, status, status_history, total_cents, created_by, placed_at, packed_at, shipped_at, delivered_at, cancelled_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const insertOrderItem = db.prepare(`
      INSERT INTO order_items (order_id, product_id, variant_id, product_name, variant_name, sku, quantity, unit_price_cents)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);

    // Create 58 realistic historical orders across the last 29 days + today
    for (let idx = 0; idx < 58; idx++) {
      const daysAgo = idx < 5 ? 0 : Math.min(28, Math.floor((idx - 4) * 0.52) + 1);
      const placedAt =
        idx < 5
          ? new Date(Date.now() - (idx + 1) * 45 * 60 * 1000).toISOString()
          : daysAgoIso(daysAgo, 9 + (idx % 9));

      let status: 'placed' | 'packed' | 'shipped' | 'delivered' | 'cancelled';
      if (daysAgo === 0) {
        status = idx % 2 === 0 ? 'placed' : 'packed';
      } else if (daysAgo <= 2) {
        status = idx % 3 === 0 ? 'packed' : 'shipped';
      } else if (idx % 14 === 0) {
        status = 'cancelled';
      } else if (daysAgo <= 5) {
        status = 'shipped';
      } else {
        status = 'delivered';
      }

      const packedAt =
        status === 'packed' || status === 'shipped' || status === 'delivered'
          ? new Date(new Date(placedAt).getTime() + 2 * 3600 * 1000).toISOString()
          : null;
      const shippedAt =
        status === 'shipped' || status === 'delivered'
          ? new Date(new Date(placedAt).getTime() + 18 * 3600 * 1000).toISOString()
          : null;
      const deliveredAt =
        status === 'delivered'
          ? new Date(new Date(placedAt).getTime() + 72 * 3600 * 1000).toISOString()
          : null;
      const cancelledAt =
        status === 'cancelled'
          ? new Date(new Date(placedAt).getTime() + 3 * 3600 * 1000).toISOString()
          : null;
      const updatedAt = deliveredAt || cancelledAt || shippedAt || packedAt || placedAt;

      const customer = CUSTOMERS[idx % CUSTOMERS.length];
      const creatorId = idx % 3 === 0 ? adminId : idx % 3 === 1 ? staff1Id : staff2Id;
      const creatorName =
        creatorId === adminId ? 'Elena Vance' : creatorId === staff1Id ? 'Marcus Cole' : 'Maya Lin';

      const history: Array<{ status: string; changedAt: string; changedBy: string; note: string }> = [
        { status: 'placed', changedAt: placedAt, changedBy: creatorName, note: 'Order created' },
      ];
      if (packedAt) history.push({ status: 'packed', changedAt: packedAt, changedBy: creatorName, note: 'Packed for dispatch' });
      if (shippedAt) history.push({ status: 'shipped', changedAt: shippedAt, changedBy: creatorName, note: 'Carrier pickup' });
      if (deliveredAt) history.push({ status: 'delivered', changedAt: deliveredAt, changedBy: 'Carrier', note: 'Delivered to customer' });
      if (cancelledAt) history.push({ status: 'cancelled', changedAt: cancelledAt, changedBy: creatorName, note: 'Cancelled before shipment' });

      // Pick 1 to 3 items per order, weighted toward high/medium velocity items
      const itemCount = (idx % 3) + 1;
      const chosenItems: Array<{ ref: SeededVariantRef; qty: number }> = [];
      const usedVariantIds = new Set<number>();

      for (let j = 0; j < itemCount; j++) {
        let pool = highPool;
        if (j === 1 || idx % 5 === 0) pool = medPool;
        if (j === 2 && idx % 4 === 0) pool = lowPool;
        if (pool.length === 0) pool = highPool;

        const candidate = pool[(idx * 3 + j * 5) % pool.length];
        if (usedVariantIds.has(candidate.variantId)) continue;
        usedVariantIds.add(candidate.variantId);
        const qty = candidate.velocityProfile === 'high' ? ((idx + j) % 3) + 1 : 1;
        chosenItems.push({ ref: candidate, qty });
      }

      const totalCents = chosenItems.reduce(
        (sum, item) => sum + item.ref.priceCents * item.qty,
        0,
      );
      const orderNum = `SP-${String(1001 + idx).padStart(4, '0')}`;
      const phone = `+1 (555) 01${String((idx * 7 + 12) % 90 + 10)}-${String(1000 + ((idx * 137) % 8999))}`;

      const oRes = insertOrder.run(
        orderNum,
        customer.name,
        customer.email,
        phone,
        customer.addr,
        idx % 7 === 0 ? 'Include gift receipt' : '',
        status,
        JSON.stringify(history),
        totalCents,
        creatorId,
        placedAt,
        packedAt,
        shippedAt,
        deliveredAt,
        cancelledAt,
        updatedAt,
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
          item.ref.priceCents,
        );

        // Log historical order movement cleanly without breaking current seeded target stock
        const currentRow = db
          .prepare('SELECT stock FROM variants WHERE id = ?')
          .get(item.ref.variantId) as { stock: number };
        const currentStock = currentRow.stock;

        insertMovement.run(
          item.ref.productId,
          item.ref.variantId,
          -item.qty,
          currentStock + item.qty,
          currentStock,
          'order_placed',
          `Order ${orderNum}`,
          orderId,
          creatorId,
          creatorName,
          placedAt,
        );

        if (status === 'cancelled' && cancelledAt) {
          insertMovement.run(
            item.ref.productId,
            item.ref.variantId,
            item.qty,
            currentStock,
            currentStock + item.qty,
            'order_cancelled',
            `Cancelled order ${orderNum}`,
            orderId,
            creatorId,
            creatorName,
            cancelledAt,
          );
        }
      }
    }

    // Add a couple of recent restock receipts so Stock History shows varied movements
    const restockSample = highPool[0];
    if (restockSample) {
      const row = db
        .prepare('SELECT stock FROM variants WHERE id = ?')
        .get(restockSample.variantId) as { stock: number };
      insertMovement.run(
        restockSample.productId,
        restockSample.variantId,
        15,
        Math.max(0, row.stock - 15),
        row.stock,
        'restock_received',
        'PO-8841 vendor shipment received',
        null,
        adminId,
        'Elena Vance',
        daysAgoIso(4, 14),
      );
    }

    // Touch updated_at timestamp check
    void now;
  });

  runSeed();
}
