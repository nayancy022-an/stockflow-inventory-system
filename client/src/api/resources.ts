import { api, refreshSession } from './axiosClient';
import type {
  Category,
  DashboardSummary,
  Order,
  Pagination,
  Product,
  Supplier,
  User,
} from '../types';



export const authApi = {
  login: (email: string, password: string) =>
    api.post<{ user: User; accessToken: string }>('/auth/login', { email, password }),
  register: (name: string, email: string, password: string) =>
    api.post<{ user: User; accessToken: string }>('/auth/register', { name, email, password }),
  refresh: () => refreshSession(),
  logout: () => api.post('/auth/logout'),
  me: () => api.get<{ user: User }>('/auth/me'),
};

export const productsApi = {
  list: (params: Record<string, unknown>) =>
    api.get<{ data: Product[]; pagination: Pagination }>('/products', { params }),
  getById: (id: number) => api.get<{ data: Product }>(`/products/${id}`),
  create: (body: Record<string, unknown>) => api.post<{ data: Product }>('/products', body),
  update: (id: number, body: Record<string, unknown>) =>
    api.patch<{ data: Product }>(`/products/${id}`, body),
  lowStock: () => api.get<{ data: Product[] }>('/products/low-stock'),
};

export const categoriesApi = {
  list: () => api.get<{ data: Category[] }>('/categories'),
};

export const ordersApi = {
  list: (params: Record<string, unknown>) =>
    api.get<{ data: Order[]; pagination: Pagination }>('/orders', { params }),
  getById: (id: number) => api.get<{ data: Order }>(`/orders/${id}`),
  create: (body: Record<string, unknown>) => api.post<{ data: Order }>('/orders', body),
  updateStatus: (id: number, status: string) =>
    api.patch<{ data: Order }>(`/orders/${id}/status`, { status }),
};

export const dashboardApi = {
  summary: () => api.get<{ data: DashboardSummary }>('/dashboard/summary'),
};

export const suppliersApi = {
  list: () => api.get<{ data: Supplier[] }>('/suppliers'),

  create: (body: {
    name: string;
    email?: string;
    phone?: string;
    address?: string;
  }) => api.post<{ data: Supplier }>('/suppliers', body),
};
