export type UserRole = 'admin' | 'staff';

export interface User {
  id: number;
  name: string;
  email: string;
  role: UserRole;
  active?: number;
  createdAt?: string;
}

export interface ProductVariant {
  id?: number;
  productId?: number;
  name: string;
  sku: string;
  priceCents: number | null;
  effectivePriceCents?: number;
  stock: number;
  archived?: number;
}

export type StockStatus = 'in_stock' | 'low_stock' | 'out_of_stock' | 'archived';

export interface Product {
  id: number;
  name: string;
  sku: string;
  category: string;
  shortDescription?: string;
  description: string;
  tags: string[];
  seoKeywords?: string[];
  priceCents: number;
  lowStockLimit: number;
  imageUrl: string;
  archived: number;
  createdAt: string;
  updatedAt: string;
  variants: ProductVariant[];
  totalStock: number;
  stockStatus: StockStatus;
}

export type OrderStatus = 'placed' | 'packed' | 'shipped' | 'delivered' | 'cancelled';

export interface OrderSummary {
  id: number;
  orderNumber: string;
  customerName: string;
  customerEmail: string;
  customerPhone?: string;
  shippingAddress: string;
  status: OrderStatus;
  totalCents: number;
  placedAt: string;
  packedAt: string | null;
  shippedAt: string | null;
  deliveredAt: string | null;
  cancelledAt: string | null;
  createdByName: string | null;
  itemCount: number;
}

export interface OrderItem {
  id: number;
  productId: number;
  variantId: number;
  productName: string;
  variantName: string;
  sku: string;
  quantity: number;
  unitPriceCents: number;
}

export interface StockMovement {
  id: number;
  productId: number;
  variantId: number;
  productName?: string;
  variantName: string;
  sku: string;
  delta: number;
  previousStock: number;
  newStock: number;
  reason: string;
  note: string;
  referenceOrderId?: number | null;
  orderNumber?: string | null;
  userName: string;
  createdAt: string;
}

export interface OrderStatusHistoryEntry {
  status: string;
  changedAt: string;
  changedBy: string;
  note: string;
}

export interface OrderDetail extends OrderSummary {
  notes: string;
  updatedAt: string;
  statusHistory?: OrderStatusHistoryEntry[];
}

export interface SalesSeriesPoint {
  day: string;
  label: string;
  salesCents: number;
  orderCount: number;
}

export interface DashboardReport {
  kpis: {
    totalProducts: number;
    totalStockUnits: number;
    dailySalesCents: number;
    todayOrderCount: number;
    totalOrders: number;
    pendingFulfillmentCount: number;
    lowStockCount: number;
    revenue30dCents: number;
    orders30dCount: number;
  };
  salesSeries: SalesSeriesPoint[];
  weeklySeries: SalesSeriesPoint[];
  monthlySeries: SalesSeriesPoint[];
  topProducts: Array<{
    productId: number;
    name: string;
    sku: string;
    category: string;
    imageUrl: string;
    unitsSold: number;
    revenueCents: number;
  }>;
  lowStockProducts: Array<{
    id: number;
    name: string;
    sku: string;
    category: string;
    lowStockLimit: number;
    totalStock: number;
  }>;
  inventoryOverview: Array<{
    category: string;
    productCount: number;
    totalUnits: number;
  }>;
  recentOrders: Array<{
    id: number;
    orderNumber: string;
    customerName: string;
    status: OrderStatus;
    totalCents: number;
    placedAt: string;
  }>;
  recentMovements: Array<{
    id: number;
    productName: string;
    sku: string;
    delta: number;
    reason: string;
    userName: string;
    createdAt: string;
  }>;
}

export interface RestockRecommendation {
  productId: number;
  name: string;
  sku: string;
  category: string;
  lowStockLimit: number;
  priceCents: number;
  imageUrl: string;
  currentStock: number;
  sold30d: number;
  avgDailySales: number;
  daysLeft: number | null;
  targetStock: number;
  recommendedReorderQty: number;
  status: 'out_of_stock' | 'critical' | 'warning' | 'healthy' | 'insufficient_data';
  statusLabel: string;
  explanation: string;
  lowestVariant: {
    id: number;
    productId: number;
    name: string;
    sku: string;
    stock: number;
  } | null;
}

export interface RestockInsights {
  summary: string;
  priorities: Array<{
    sku: string;
    action: string;
    rationale: string;
  }>;
}

export interface LoginAlert {
  id: number;
  ipAddress: string;
  deviceLabel: string;
  isNewDevice: number;
  acknowledged: number;
  createdAt: string;
}

export type AppRoute =
  | 'home'
  | 'login'
  | 'dashboard'
  | 'products'
  | 'product-new'
  | 'product-edit'
  | 'stock'
  | 'orders'
  | 'order-detail'
  | 'order-new'
  | 'restock'
  | 'staff'
  | 'security';
