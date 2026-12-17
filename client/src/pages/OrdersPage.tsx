
import { useCallback, useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { AxiosError } from 'axios';

import {
  ordersApi,
  productsApi,
  suppliersApi,
} from '../api/resources';

import type {
  Order,
  Product,
  Supplier,
} from '../types';
import { useAuth } from '../auth/AuthContext';
import Modal from '../components/Modal';

type OrderType = 'SALE' | 'PURCHASE';

type OrderLine = {
  productId: number | '';
  quantity: string;
};

const statusStyles: Record<string, string> = {
  CONFIRMED: 'border border-[#cbd9e9] bg-[#e9eff7] text-[#45678d]',
  FULFILLED: 'border border-[#d0dfcd] bg-[#e8f0e5] text-[#376b43]',
  CANCELLED: 'border border-[#e0ded7] bg-[#eeece6] text-[#77776e]',
  PENDING: 'border border-[#ecd9b4] bg-[#fbf0d9] text-[#a66b19]',
};

const inr = (value: number) =>
  '₹' +
  Number(value).toLocaleString('en-IN', {
    maximumFractionDigits: 2,
  });

export default function OrdersPage() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [cancelConfirmationOpen, setCancelConfirmationOpen] = useState(false);
  const [cancelSuccess, setCancelSuccess] = useState<string | null>(null);
  const detailRequestSequence = useRef(0);
  const detailTriggerRef = useRef<HTMLButtonElement | null>(null);
  const { user } = useAuth();

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      const response = await ordersApi.list({ page: 1, limit: 20 });
      setOrders(response.data.data);
    } catch {
      setError('Unable to load orders. Please try again.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const sales = orders.filter((o) => o.type === 'SALE').length;
  const purchases = orders.filter((o) => o.type === 'PURCHASE').length;
  const hasRestrictedTotals = orders.some((order) => order.totalAmount === null);

  const totalValue = orders.reduce(
    (sum, o) => sum + Number(o.totalAmount ?? 0),
    0,
  );

  const openOrder = async (id: number, trigger: HTMLButtonElement) => {
    const requestSequence = ++detailRequestSequence.current;
    detailTriggerRef.current = trigger;
    setDetailLoading(true);
    setDetailError(null);
    setCancelSuccess(null);
    setSelectedOrder(null);
    try {
      const response = await ordersApi.getById(id);
      if (requestSequence !== detailRequestSequence.current) return;
      setSelectedOrder(response.data.data);
    } catch (err) {
      if (requestSequence !== detailRequestSequence.current) return;
      const response = (err as AxiosError<{ message?: string }>).response?.data;
      setDetailError(response?.message ?? 'Could not load order details.');
    } finally {
      if (requestSequence === detailRequestSequence.current) {
        setDetailLoading(false);
      }
    }
  };

  const closeOrderDetails = () => {
    detailRequestSequence.current += 1;
    setDetailLoading(false);
    setSelectedOrder(null);
    setDetailError(null);
    setCancelConfirmationOpen(false);
    setCancelSuccess(null);
  };

  const cancelSelectedOrder = async () => {
    if (
      !selectedOrder ||
      !user ||
      !['ADMIN', 'MANAGER'].includes(user.role) ||
      !['PENDING', 'CONFIRMED'].includes(selectedOrder.status)
    ) {
      return;
    }
    setActionLoading(true);
    setDetailError(null);
    try {
      const response = await ordersApi.updateStatus(selectedOrder.id, 'CANCELLED');
      setSelectedOrder(response.data.data);
      setCancelConfirmationOpen(false);
      setCancelSuccess(`Order ${selectedOrder.orderNumber} was cancelled.`);
      await load();
    } catch (err) {
      const response = (err as AxiosError<{ message?: string }>).response?.data;
      setDetailError(response?.message ?? 'Unable to cancel this order. Please refresh and try again.');
    } finally {
      setActionLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <p className="text-sm text-[#596653]">Order management</p>

          <h1 className="mt-1 text-2xl font-bold text-[#294b38]">
            Orders
          </h1>

          <p className="mt-1 text-sm text-[#596653]">
            Manage your purchases and sales in one place.
          </p>
        </div>

        <button
          onClick={() => setShowForm((value) => !value)}
          className="sf-button-primary"
        >
          {showForm ? 'Close form ×' : '+ New Order'}
        </button>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <SummaryCard
          label="Recent orders"
          value={loading ? '—' : orders.length}
        />

        <SummaryCard
          label="Sales orders"
          value={loading ? '—' : sales}
        />

        <SummaryCard
          label="Purchase orders"
          value={loading ? '—' : purchases}
        />

        <SummaryCard
          label="Recent order value"
          value={loading ? '—' : hasRestrictedTotals ? 'Restricted' : inr(totalValue)}
          green
        />
      </div>

      {showForm && (
        <NewOrderForm
          onCreated={() => {
            setShowForm(false);
            load();
          }}
        />
      )}

      <section className="overflow-hidden rounded-2xl border border-[#dfddcf] bg-[#f8f6ef] shadow-[0_4px_12px_rgba(60,60,40,0.04)]">
        <div className="border-b border-[#e3e0d4] p-5">
          <h2 className="text-lg font-bold text-[#294b38]">
            Recent Orders
          </h2>

          <p className="mt-1 text-xs text-[#596653]">
            Your latest purchase and sales transactions
          </p>
        </div>

        {loading ? (
          <div role="status" aria-busy="true" className="p-12 text-center text-sm text-[#596653]">
            Loading orders...
          </div>
        ) : error ? (
          <div className="p-10 text-center">
            <p className="text-sm text-red-700">{error}</p>

            <button
              onClick={load}
              className="mt-3 rounded-lg bg-[#254b38] px-4 py-2 text-sm text-white"
            >
              Try again
            </button>
          </div>
        ) : orders.length === 0 ? (
          <div className="p-12 text-center">
            <div className="text-4xl text-[#9aa28f]">⇄</div>

            <h3 className="mt-3 font-semibold text-[#294b38]">
              No orders yet
            </h3>

            <p className="mt-1 text-sm text-[#596653]">
              Create your first sale or purchase to get started.
            </p>

            <button
              onClick={() => setShowForm(true)}
              className="mt-4 rounded-lg bg-[#315d43] px-4 py-2 text-sm font-medium text-white"
            >
              + Create New Order
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] text-left text-sm">
              <thead className="bg-[#eeece2] text-xs uppercase tracking-wider text-[#596653]">
                <tr>
                  <th className="px-5 py-4 font-semibold">
                    Order Number
                  </th>
                  <th className="px-5 py-4 font-semibold">Type</th>
                  <th className="px-5 py-4 font-semibold">Status</th>
                  <th className="px-5 py-4 text-right font-semibold">
                    Total Amount
                  </th>
                  <th className="px-5 py-4 font-semibold">
                    Created By
                  </th>
                  <th className="px-5 py-4 text-right font-semibold">Action</th>
                </tr>
              </thead>

              <tbody className="divide-y divide-[#e7e4d8]">
                {orders.map((order) => (
                  <tr
                    key={order.id}
                    className="transition hover:bg-[#f0eee5]"
                  >
                    <td className="px-5 py-4">
                      <span className="font-mono text-xs font-semibold text-[#294b38]">
                        {order.orderNumber}
                      </span>
                    </td>

                    <td className="px-5 py-4">
                      <span
                        className={`inline-flex rounded-lg px-2.5 py-1 text-xs font-semibold ${
                          order.type === 'SALE'
                            ? 'bg-[#e8f0e5] text-[#376b43]'
                            : 'bg-[#e9eff7] text-[#45678d]'
                        }`}
                      >
                        {order.type === 'SALE' ? 'Sale' : 'Purchase'}
                      </span>
                    </td>

                    <td className="px-5 py-4">
                      <span
                        className={`inline-flex rounded-full px-3 py-1 text-xs font-semibold ${
                          statusStyles[order.status] ??
                          'bg-[#eeece6] text-[#77776e]'
                        }`}
                      >
                        {order.status}
                      </span>
                    </td>

                    <td className="px-5 py-4 text-right font-semibold text-[#294b38]">
                      {order.totalAmount === null
                        ? 'Restricted'
                        : inr(Number(order.totalAmount))}
                    </td>

                    <td className="px-5 py-4 text-[#596653]">
                      {order.createdBy?.name ?? '—'}
                    </td>
                    <td className="px-5 py-4 text-right">
                      <button type="button" onClick={(event) => void openOrder(order.id, event.currentTarget)} disabled={detailLoading} aria-busy={detailLoading} className="min-h-10 rounded-lg border border-[#cbd8c8] bg-[#e9eee5] px-3 py-2 text-xs font-semibold text-[#315d43] shadow-[inset_0_1px_1px_white,0_1px_2px_rgba(38,60,48,0.07)] transition hover:bg-[#dfe8da] disabled:cursor-not-allowed disabled:opacity-50">
                        {detailLoading ? 'Opening…' : 'View details'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {!loading && !error && orders.length > 0 && (
          <div className="border-t border-[#e3e0d4] px-5 py-4">
            <p className="text-xs text-[#596653]">
              Showing latest {orders.length} orders
            </p>
          </div>
        )}
      </section>

      {(detailLoading || detailError || selectedOrder) && (
        <Modal title="Order details" subtitle="Order information" onClose={closeOrderDetails} returnFocus={() => detailTriggerRef.current} className="max-w-2xl">
            {detailLoading ? <div role="status" aria-busy="true" className="p-10 text-center text-sm text-[#596653]">Loading order details…</div> :
              detailError && !selectedOrder ? <div role="alert" className="p-6"><p className="text-sm text-[#84342a]">{detailError}</p></div> :
              selectedOrder ? (
                <div className="space-y-5 p-4 sm:p-6">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div><p className="font-mono text-sm font-semibold text-[#294b38]">{selectedOrder.orderNumber}</p><p className="mt-1 text-xs text-[#596653]">{new Date(selectedOrder.createdAt).toLocaleString('en-IN')}</p></div>
                    <span className={`rounded-full px-3 py-1 text-xs font-semibold ${statusStyles[selectedOrder.status]}`}>{selectedOrder.status}</span>
                  </div>
                  {cancelSuccess && <p role="status" className="rounded-xl border border-[#d0dfcd] bg-[#e8f0e5] p-3 text-sm font-medium text-[#315d43]">{cancelSuccess}</p>}
                  <div className="grid gap-3 sm:grid-cols-3">
                    <DetailValue label="Order type" value={selectedOrder.type === 'SALE' ? 'Sale' : 'Purchase'} />
                    <DetailValue label="Created by" value={selectedOrder.createdBy?.name ?? '—'} />
                    <DetailValue
                      label="Total amount"
                      value={
                        selectedOrder.totalAmount === null
                          ? 'Restricted'
                          : inr(Number(selectedOrder.totalAmount))
                      }
                    />
                    {selectedOrder.type === 'PURCHASE' && <DetailValue label="Supplier" value={selectedOrder.supplier?.name ?? 'Not specified'} />}
                    {selectedOrder.type === 'SALE' && <DetailValue label="Customer" value={selectedOrder.customerName ?? 'Not specified'} />}
                  </div>
                  <div>
                    <h3 className="mb-2 text-sm font-bold text-[#294b38]">Items</h3>
                    <div className="overflow-x-auto rounded-xl border border-[#e0ddcf]">
                      <table className="w-full min-w-[420px] text-sm">
                        <thead className="bg-[#eeece2] text-xs text-[#596653]"><tr><th scope="col" className="px-3 py-3 text-left">Product</th><th scope="col" className="px-3 py-3 text-right">Qty</th><th scope="col" className="px-3 py-3 text-right">Unit price</th><th scope="col" className="px-3 py-3 text-right">Total</th></tr></thead>
                        <tbody className="divide-y divide-[#e7e4d8]">
                          {(selectedOrder.items ?? []).map((item) => (
                            <tr key={item.id}>
                              <td className="px-3 py-3 font-medium text-[#294b38]">
                                <span>
                                  {item.product?.name ?? `Product #${item.productId}`}
                                </span>
                                {item.product?.sku && (
                                  <span className="mt-1 block font-mono text-xs text-[#596653]">
                                    {item.product.sku}
                                  </span>
                                )}
                              </td>
                              <td className="px-3 py-3 text-right">
                                {item.quantity}
                              </td>
                              <td className="px-3 py-3 text-right">
                                {item.unitPrice === null
                                  ? 'Restricted'
                                  : inr(Number(item.unitPrice))}
                              </td>
                              <td className="px-3 py-3 text-right font-semibold">
                                {item.lineTotal === null
                                  ? 'Restricted'
                                  : inr(Number(item.lineTotal))}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                  {detailError && <p role="alert" className="rounded-lg border border-[#e5bcb1] bg-[#f8e5df] p-3 text-sm text-[#84342a]">{detailError}</p>}
                  <div className="flex flex-wrap justify-end gap-2 border-t border-[#e3e0d4] pt-4">
                    {user && ['ADMIN', 'MANAGER'].includes(user.role) && ['PENDING', 'CONFIRMED'].includes(selectedOrder.status) && <button type="button" onClick={() => setCancelConfirmationOpen(true)} disabled={actionLoading} className="min-h-11 rounded-xl border border-[#ddb7ad] bg-[#f8e5df] px-4 py-2.5 text-sm font-semibold text-[#84342a] shadow-[inset_0_1px_1px_white,0_1px_2px_rgba(80,40,30,0.08)] hover:bg-[#f4d8d0] disabled:opacity-50">Cancel order</button>}
                    <button type="button" onClick={closeOrderDetails} className="min-h-11 rounded-xl border border-[#1e422f] bg-[#315d43] px-5 py-2.5 text-sm font-semibold text-white shadow-[0_2px_0_#193526] hover:bg-[#294f39]">Done</button>
                  </div>
                </div>
              ) : null}
        </Modal>
      )}

      {cancelConfirmationOpen && selectedOrder && (
        <Modal
          title="Cancel this order?"
          subtitle="Confirm cancellation"
          onClose={() => {
            if (!actionLoading) setCancelConfirmationOpen(false);
          }}
          className="max-w-md"
          layer="top"
        >
          <div className="space-y-4 p-4 sm:p-6">
            <p className="text-sm leading-6 text-[#465548]">
              Cancel <span className="font-mono font-semibold text-[#294b38]">{selectedOrder.orderNumber}</span>? Its inventory movement will be reversed.
            </p>
            <div className="flex flex-col-reverse justify-end gap-2 border-t border-[#e3e0d4] pt-4 sm:flex-row">
              <button
                type="button"
                onClick={() => setCancelConfirmationOpen(false)}
                disabled={actionLoading}
                className="min-h-11 rounded-xl border border-[#d4d0c2] bg-[#f1efe5] px-4 py-2.5 text-sm font-semibold text-[#405245] hover:bg-[#e9e6da] disabled:opacity-50"
              >
                Keep order
              </button>
              <button
                type="button"
                onClick={() => void cancelSelectedOrder()}
                disabled={actionLoading}
                aria-busy={actionLoading}
                className="min-h-11 rounded-xl border border-[#1e422f] bg-[#315d43] px-4 py-2.5 text-sm font-semibold text-white shadow-[0_2px_0_#193526] hover:bg-[#294f39] disabled:opacity-50"
              >
                {actionLoading ? 'Cancelling…' : 'Confirm cancellation'}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}

function DetailValue({ label, value }: { label: string; value: string }) {
  return <div className="rounded-xl border border-[#e0ddcf] bg-[#f1efe5] p-3"><p className="text-xs text-[#596653]">{label}</p><p className="mt-1 break-words text-sm font-semibold text-[#294b38]">{value}</p></div>;
}

function SummaryCard({
  label,
  value,
  green = false,
}: {
  label: string;
  value: string | number;
  green?: boolean;
}) {
  return (
    <div
      className={`rounded-2xl border p-5 shadow-[0_3px_8px_rgba(60,60,40,0.04)] ${
        green
          ? 'border-[#d5dfd1] bg-[#e9eee5]'
          : 'border-[#e0ddcf] bg-[#f8f6ef]'
      }`}
    >
      <p className="text-sm text-[#596653]">{label}</p>

      <p className="mt-2 text-2xl font-bold text-[#294b38]">
        {value}
      </p>
    </div>
  );
}

function NewOrderForm({
  onCreated,
}: {
  onCreated: () => void;
}) {
  const { user } = useAuth();
  const canManageSuppliers = user?.role === 'ADMIN' || user?.role === 'MANAGER';
  const [type, setType] = useState<OrderType>('SALE');

  const [products, setProducts] = useState<Product[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);

  const [lines, setLines] = useState<OrderLine[]>([
    { productId: '', quantity: '1' },
  ]);

  const [supplierId, setSupplierId] = useState<number | ''>('');
  const [supplierSearch, setSupplierSearch] = useState('');
  const [customerName, setCustomerName] = useState('');

  const [showSupplierForm, setShowSupplierForm] = useState(false);

  const [supplierName, setSupplierName] = useState('');
  const [supplierEmail, setSupplierEmail] = useState('');
  const [supplierPhone, setSupplierPhone] = useState('');

  const [error, setError] = useState<string | null>(null);

  const [saving, setSaving] = useState(false);
  const [loadingProducts, setLoadingProducts] = useState(true);
  const [loadingSuppliers, setLoadingSuppliers] = useState(true);
  const [savingSupplier, setSavingSupplier] = useState(false);

  const loadSuppliers = useCallback(() => {
    setLoadingSuppliers(true);

    suppliersApi
      .list()
      .then((r) => setSuppliers(r.data.data))
      .catch(() => setError('Could not load suppliers.'))
      .finally(() => setLoadingSuppliers(false));
  }, []);

  useEffect(() => {
    productsApi
      .list({ limit: 100, sort: 'name', order: 'asc' })
      .then((r) => setProducts(r.data.data))
      .catch(() => setError('Could not load products. Please try again.'))
      .finally(() => setLoadingProducts(false));

    loadSuppliers();
  }, [loadSuppliers]);

  const updateLine = (
    index: number,
    field: keyof OrderLine,
    value: number | '' | string,
  ) => {
    setLines((current) =>
      current.map((line, i) =>
        i === index ? { ...line, [field]: value } : line,
      ),
    );
  };

  const addLine = () => {
    setLines((current) => [
      ...current,
      { productId: '', quantity: '1' },
    ]);
  };

  const removeLine = (index: number) => {
    setLines((current) => current.filter((_, i) => i !== index));
  };

  const getProduct = (id: number | '') =>
    products.find((p) => p.id === id);

  const total = lines.reduce((sum, line) => {
    const product = getProduct(line.productId);

    if (!product) return sum;

    const price =
      type === 'SALE'
        ? Number(product.unitPrice)
        : Number(product.costPrice);

    return sum + price * Number(line.quantity || 0);
  }, 0);

  const createSupplier = async () => {
    if (supplierName.trim().length < 2) {
      setError('Supplier name must contain at least 2 characters.');
      return;
    }

    setError(null);
    setSavingSupplier(true);

    try {
      const response = await suppliersApi.create({
        name: supplierName.trim(),
        email: supplierEmail.trim() || undefined,
        phone: supplierPhone.trim() || undefined,
      });

      const newSupplier = response.data.data;

      setSuppliers((current) =>
        [...current, newSupplier].sort((a, b) =>
          a.name.localeCompare(b.name),
        ),
      );

      setSupplierId(newSupplier.id);
      setSupplierSearch('');
      setSupplierName('');
      setSupplierEmail('');
      setSupplierPhone('');
      setShowSupplierForm(false);
    } catch (err) {
      const res = (
        err as AxiosError<{ error?: string; message?: string }>
      ).response?.data;

      setError(res?.message ?? 'Could not create supplier.');
    } finally {
      setSavingSupplier(false);
    }
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (
      lines.some(
        (line) =>
          !line.productId ||
          !Number.isInteger(Number(line.quantity)) ||
          Number(line.quantity) < 1,
      )
    ) {
      setError(
        'Please select a product and enter a valid quantity for every item.',
      );
      return;
    }

    const productIds = lines.map((line) => line.productId);

    if (new Set(productIds).size !== productIds.length) {
      setError(
        'Please select each product only once. Adjust its quantity instead.',
      );
      return;
    }

    if (type === 'SALE') {
      const insufficient = lines.some((line) => {
        const product = getProduct(line.productId);

        return (
          !product ||
          Number(line.quantity) > product.quantityInStock
        );
      });

      if (insufficient) {
        setError(
          'One or more products do not have enough available stock.',
        );
        return;
      }
    }

    setSaving(true);

    try {
      await ordersApi.create({
        type,

        supplierId:
          type === 'PURCHASE' && supplierId
            ? Number(supplierId)
            : undefined,

        customerName:
          type === 'SALE'
            ? customerName.trim() || undefined
            : undefined,

        items: lines.map((line) => ({
          productId: Number(line.productId),
          quantity: Number(line.quantity),
        })),
      });

      onCreated();
    } catch (err) {
      const res = (
        err as AxiosError<{ error?: string; message?: string }>
      ).response?.data;

      setError(
        res?.error === 'INSUFFICIENT_STOCK'
          ? 'Not enough stock for one or more selected products.'
          : res?.message ?? 'Order failed. Please check the details.',
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="rounded-2xl border border-[#d9ddce] bg-[#f8f6ef] p-5 shadow-[0_4px_12px_rgba(60,60,40,0.05)]">
      <div className="mb-5">
        <h2 className="text-lg font-bold text-[#294b38]">
          Create New Order
        </h2>

        <p className="mt-1 text-xs text-[#596653]">
          Record stock coming into or going out of your inventory.
        </p>
      </div>

      <div className="mb-6 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => {
            setType('SALE');
            setError(null);
          }}
          className={`rounded-xl border px-5 py-2.5 text-sm font-semibold transition ${
            type === 'SALE'
              ? 'border-[#254b38] bg-[#315d43] text-white shadow-md'
              : 'border-[#dcd9ca] bg-[#f1efe5] text-[#687568] hover:bg-[#eae8dd]'
          }`}
        >
          Sale
        </button>

        <button
          type="button"
          onClick={() => {
            setType('PURCHASE');
            setError(null);
          }}
          className={`rounded-xl border px-5 py-2.5 text-sm font-semibold transition ${
            type === 'PURCHASE'
              ? 'border-[#254b38] bg-[#315d43] text-white shadow-md'
              : 'border-[#dcd9ca] bg-[#f1efe5] text-[#687568] hover:bg-[#eae8dd]'
          }`}
        >
          Purchase
        </button>
      </div>

      <form onSubmit={submit}>
        {type === 'PURCHASE' && (
          <div className="mb-5">
            <div className="mb-2 flex items-center justify-between gap-3">
              <label className="text-xs font-semibold text-[#687568]">
                Supplier (Optional)
              </label>

              {canManageSuppliers && (
                <button
                  type="button"
                  onClick={() => {
                    setShowSupplierForm((value) => !value);
                    setError(null);
                  }}
                  className="text-xs font-semibold text-[#37694b] hover:underline"
                >
                  {showSupplierForm ? 'Cancel' : '+ Add Supplier'}
                </button>
              )}
            </div>

            <input
              value={supplierSearch}
              onChange={(e) => setSupplierSearch(e.target.value)}
              placeholder="Search suppliers..."
              aria-label="Search suppliers for purchase order"
              className="mb-2 w-full rounded-xl border border-[#dcd9ca] bg-[#f1efe5] px-3 py-2.5 text-sm text-[#294b38] outline-none focus:border-[#547b5d]"
            />
            <select
              value={supplierId}
              onChange={(e) =>
                setSupplierId(
                  e.target.value ? Number(e.target.value) : '',
                )
              }
              disabled={loadingSuppliers}
              className="w-full rounded-xl border border-[#dcd9ca] bg-[#f1efe5] px-3 py-2.5 text-sm text-[#294b38] outline-none focus:border-[#547b5d] disabled:opacity-60"
            >
              <option value="">
                {loadingSuppliers
                  ? 'Loading suppliers...'
                  : 'Select a supplier (optional)'}
              </option>

              {suppliers
                .filter((supplier) =>
                  supplier.id === supplierId ||
                  `${supplier.name} ${supplier.email ?? ''} ${supplier.phone ?? ''}`
                    .toLocaleLowerCase()
                    .includes(supplierSearch.trim().toLocaleLowerCase()),
                )
                .map((supplier) => (
                <option key={supplier.id} value={supplier.id}>
                  {supplier.name}
                </option>
                ))}
            </select>

            {showSupplierForm && (
              <div className="mt-3 rounded-xl border border-[#e0ddcf] bg-[#f1efe5] p-4">
                <h3 className="mb-3 text-sm font-bold text-[#294b38]">
                  Add New Supplier
                </h3>

                <div className="grid gap-3 sm:grid-cols-2">
                  <label htmlFor="order-supplier-name" className="text-xs font-semibold text-[#596653]">
                    Supplier name *
                    <input
                      id="order-supplier-name"
                      value={supplierName}
                      onChange={(e) => setSupplierName(e.target.value)}
                      required
                      minLength={2}
                      maxLength={120}
                      className="mt-1.5 w-full rounded-lg border border-[#cbc7b8] bg-[#f8f6ef] px-3 py-2.5 text-sm font-normal text-[#294b38] shadow-[inset_2px_2px_4px_rgba(70,65,49,0.07)] focus:border-[#547b5d]"
                    />
                  </label>

                  <label htmlFor="order-supplier-email" className="text-xs font-semibold text-[#596653]">
                    Email (optional)
                    <input
                      id="order-supplier-email"
                      type="email"
                      value={supplierEmail}
                      onChange={(e) => setSupplierEmail(e.target.value)}
                      className="mt-1.5 w-full rounded-lg border border-[#cbc7b8] bg-[#f8f6ef] px-3 py-2.5 text-sm font-normal text-[#294b38] shadow-[inset_2px_2px_4px_rgba(70,65,49,0.07)] focus:border-[#547b5d]"
                    />
                  </label>

                  <label htmlFor="order-supplier-phone" className="text-xs font-semibold text-[#596653]">
                    Phone (optional)
                    <input
                      id="order-supplier-phone"
                      type="tel"
                      value={supplierPhone}
                      onChange={(e) => setSupplierPhone(e.target.value)}
                      maxLength={30}
                      className="mt-1.5 w-full rounded-lg border border-[#cbc7b8] bg-[#f8f6ef] px-3 py-2.5 text-sm font-normal text-[#294b38] shadow-[inset_2px_2px_4px_rgba(70,65,49,0.07)] focus:border-[#547b5d]"
                    />
                  </label>
                </div>

                <button
                  type="button"
                  onClick={(e) => {
                    const container = e.currentTarget.parentElement;
                    const emailInput = container?.querySelector(
                      'input[type="email"]',
                    ) as HTMLInputElement | null;

                    if (emailInput && !emailInput.reportValidity()) {
                      return;
                    }

                    void createSupplier();
                  }}
                  disabled={
                    savingSupplier || supplierName.trim().length < 2
                  }
                  className="mt-3 rounded-lg bg-[#315d43] px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
                >
                  {savingSupplier ? 'Saving...' : 'Save Supplier'}
                </button>
              </div>
            )}
          </div>
        )}

        {type === 'SALE' && (
          <div className="mb-5">
            <label htmlFor="order-customer-name" className="mb-1.5 block text-xs font-semibold text-[#596653]">
              Customer Name (Optional)
            </label>

            <input
              id="order-customer-name"
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              placeholder="Enter customer name"
              className="w-full rounded-xl border border-[#dcd9ca] bg-[#f1efe5] px-3 py-2.5 text-sm text-[#294b38] outline-none placeholder:text-[#596653] focus:border-[#547b5d]"
            />
          </div>
        )}

        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-sm font-bold text-[#294b38]">
            Order Items
          </h3>

          <button
            type="button"
            onClick={addLine}
            disabled={loadingProducts || products.length === 0}
            className="rounded-lg border border-[#cbd8c8] bg-[#e9eee5] px-3 py-2 text-xs font-semibold text-[#315d43] disabled:opacity-50"
          >
            + Add Product
          </button>
        </div>

        {loadingProducts ? (
          <p className="rounded-xl bg-[#f1efe5] p-5 text-center text-sm text-[#596653]">
            Loading products...
          </p>
        ) : products.length === 0 ? (
          <p className="rounded-xl bg-[#f1efe5] p-5 text-center text-sm text-[#596653]">
            No products available. Add products before creating an order.
          </p>
        ) : (
          <div className="space-y-3">
            {lines.map((line, index) => {
              const selectedProduct = getProduct(line.productId);

              const price = selectedProduct
                ? type === 'SALE'
                  ? Number(selectedProduct.unitPrice)
                  : Number(selectedProduct.costPrice)
                : 0;

              const selectedIds = lines
                .filter((_, i) => i !== index)
                .map((item) => item.productId);

              return (
                <div
                  key={index}
                  className="grid grid-cols-1 items-end gap-3 rounded-xl border border-[#e0ddcf] bg-[#f1efe5] p-3 sm:grid-cols-[1fr_120px_140px_auto]"
                >
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-[#687568]">
                      Product {index + 1}
                    </label>

                    <select
                      value={line.productId}
                      onChange={(e) =>
                        updateLine(
                          index,
                          'productId',
                          e.target.value
                            ? Number(e.target.value)
                            : '',
                        )
                      }
                      required
                      className="w-full rounded-lg border border-[#dcd9ca] bg-[#f8f6ef] px-3 py-2.5 text-sm text-[#294b38] outline-none focus:border-[#547b5d]"
                    >
                      <option value="">Choose product</option>

                      {products.map((product) => (
                        <option
                          key={product.id}
                          value={product.id}
                          disabled={
                            selectedIds.includes(product.id) ||
                            (type === 'SALE' &&
                              product.quantityInStock <= 0)
                          }
                        >
                          {product.name}
                          {type === 'SALE'
                            ? ` (Stock: ${product.quantityInStock})`
                            : ''}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-[#687568]">
                      Quantity
                    </label>

                    <input
                      type="number"
                      min={1}
                      step={1}
                      max={
                        type === 'SALE'
                          ? selectedProduct?.quantityInStock
                          : undefined
                      }
                      value={line.quantity}
                      onChange={(e) =>
                        updateLine(index, 'quantity', e.target.value)
                      }
                      required
                      className="w-full rounded-lg border border-[#dcd9ca] bg-[#f8f6ef] px-3 py-2.5 text-sm text-[#294b38] outline-none focus:border-[#547b5d]"
                    />
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-[#687568]">
                      {type === 'SALE' ? 'Sale price' : 'Cost price'}
                    </label>

                    <p className="rounded-lg border border-[#dcd9ca] bg-[#eae8dd] px-3 py-2.5 text-sm font-semibold text-[#294b38]">
                      {selectedProduct ? inr(price) : '—'}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => removeLine(index)}
                    disabled={lines.length === 1}
                    title="Remove product"
                    className="rounded-lg px-3 py-2.5 text-sm font-semibold text-red-700 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-30"
                  >
                    Remove
                  </button>

                  {selectedProduct && type === 'SALE' && (
                    <p className="text-xs text-[#596653] sm:col-span-4">
                      Available stock: {selectedProduct.quantityInStock}{' '}
                      units
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        )}

        <div className="mt-5 flex flex-col gap-3 border-t border-[#e4e1d6] pt-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-xs text-[#596653]">
              Estimated order total
            </p>

            <p className="mt-1 text-2xl font-bold text-[#294b38]">
              {inr(total)}
            </p>
          </div>

          <button
            type="submit"
            disabled={
              saving ||
              loadingProducts ||
              products.length === 0 ||
              lines.some(
                (line) =>
                  !line.productId ||
                  !Number.isInteger(Number(line.quantity)) ||
                  Number(line.quantity) < 1,
              )
            }
            className="sf-button-primary px-6 py-3"
          >
            {saving
              ? 'Recording...'
              : type === 'SALE'
                ? 'Record Sale'
                : 'Record Purchase'}
          </button>
        </div>

        <p className="mt-3 text-xs text-[#596653]">
          {type === 'SALE'
            ? 'Stock will decrease after the sale is successfully recorded.'
            : 'Stock will increase after the purchase is successfully recorded.'}
        </p>

        {error && (
          <p className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
            {error}
          </p>
        )}
      </form>
    </section>
  );
}
