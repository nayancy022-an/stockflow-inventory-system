export type Role = 'ADMIN' | 'MANAGER' | 'STAFF';

export interface User {
  id: number;
  name: string;
  email: string;
  role: Role;
  isActive: boolean;
  createdAt: string;
}

export interface Product {
  id: number;
  sku: string;
  name: string;
  description?: string | null;
  unitPrice: string;
  costPrice?: string;
  quantityInStock: number;
  reorderLevel: number;
  category?: { id: number; name: string } | null;
  supplier?: { id: number; name: string } | null;
}

export interface Category {
  id: number;
  name: string;
  description?: string | null;
}

export interface Pagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface Order {
  id: number;
  orderNumber: string;
  type: 'SALE' | 'PURCHASE';
  status: 'PENDING' | 'CONFIRMED' | 'FULFILLED' | 'CANCELLED';
  totalAmount: string | null;
  customerName?: string | null;
  createdAt: string;
  createdBy?: { id: number; name: string };
  _count?: { items: number };
  supplier?: Supplier | null;
  items?: OrderItem[];
}

export interface OrderItem {
  id: number;
  productId: number;
  quantity: number;
  unitPrice: string | null;
  lineTotal: string | null;
  product?: Pick<Product, 'id' | 'name' | 'sku'>;
}

export interface DashboardSummary {
  totalProducts: number;
  lowStockCount: number;
  stockValue: string | null;
  salesOrders: number;
  salesRevenue: string;
  purchaseOrders: number;
  purchaseTotal: string | null;
  topProducts: { id: number; name: string; unitsSold: number; revenue: string }[];
  lowStockProducts: Pick<Product, 'id' | 'sku' | 'name' | 'quantityInStock' | 'reorderLevel'>[];
  recentOrders: Array<
    Pick<
      Order,
      'id' | 'orderNumber' | 'type' | 'status' | 'totalAmount' | 'customerName' | 'createdAt'
    > & {
      createdBy: { name: string };
      supplier: { name: string } | null;
    }
  >;
}

export interface Supplier {
  id: number;
  name: string;
  email?: string | null;
  phone?: string | null;
  address?: string | null;
}
