import { AxiosError } from 'axios';
import { FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import {
  categoriesApi,
  productsApi,
  suppliersApi,
} from '../api/resources';
import { useAuth } from '../auth/AuthContext';
import Modal from '../components/Modal';
import type { Category, Pagination, Product, Supplier } from '../types';

type StockStatus = 'ALL' | 'LOW_STOCK' | 'IN_STOCK';
type ProductFormState = {
  sku: string;
  name: string;
  description: string;
  unitPrice: string;
  costPrice: string;
  quantityInStock: string;
  reorderLevel: string;
  categoryId: string;
  supplierId: string;
};

const PAGE_SIZE = 10;
const MAX_INT = 2_147_483_647;
const MAX_PRICE = 9_999_999_999.99;

const inr = (value: number) =>
  '₹' + Number(value).toLocaleString('en-IN', { maximumFractionDigits: 2 });

function formValues(product: Product | null): ProductFormState {
  return {
    sku: product?.sku ?? '',
    name: product?.name ?? '',
    description: product?.description ?? '',
    unitPrice: product?.unitPrice ?? '',
    costPrice: product?.costPrice ?? '',
    quantityInStock: product ? String(product.quantityInStock) : '0',
    reorderLevel: product ? String(product.reorderLevel) : '10',
    categoryId: product?.category ? String(product.category.id) : '',
    supplierId: product?.supplier ? String(product.supplier.id) : '',
  };
}

export default function ProductsPage() {
  const { user } = useAuth();
  const canManage = user?.role === 'ADMIN' || user?.role === 'MANAGER';

  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [pagination, setPagination] = useState<Pagination | null>(null);
  const [search, setSearch] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [stockStatus, setStockStatus] = useState<StockStatus>('ALL');
  const [page, setPage] = useState(1);
  const [refreshKey, setRefreshKey] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [referenceError, setReferenceError] = useState<string | null>(null);
  const [formProduct, setFormProduct] = useState<Product | null | undefined>();
  const [viewingProduct, setViewingProduct] = useState<Product | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const requestSequence = useRef(0);
  const detailRequestSequence = useRef(0);
  const detailTriggerRef = useRef<HTMLButtonElement | null>(null);

  const loadProducts = useCallback(async () => {
    const requestId = ++requestSequence.current;
    setLoading(true);
    setError(null);

    try {
      const response = await productsApi.list({
        search: search.trim() || undefined,
        categoryId: categoryId || undefined,
        stockStatus: stockStatus === 'ALL' ? undefined : stockStatus,
        page,
        limit: PAGE_SIZE,
        sort: 'name',
        order: 'asc',
      });
      if (requestId !== requestSequence.current) return;
      setProducts(response.data.data);
      setPagination(response.data.pagination);
    } catch {
      if (requestId === requestSequence.current) {
        setError('Failed to load products. Please try again.');
      }
    } finally {
      if (requestId === requestSequence.current) setLoading(false);
    }
  }, [categoryId, page, search, stockStatus]);

  useEffect(() => {
    let active = true;
    categoriesApi
      .list()
      .then((response) => {
        if (active) setCategories(response.data.data);
      })
      .catch(() => {
        if (active) setReferenceError('Categories could not be loaded.');
      });
    suppliersApi
      .list()
      .then((response) => {
        if (active) setSuppliers(response.data.data);
      })
      .catch(() => {
        if (active) setReferenceError('Some product options could not be loaded.');
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => void loadProducts(), search ? 250 : 0);
    return () => {
      window.clearTimeout(timer);
      requestSequence.current += 1;
    };
  }, [loadProducts, refreshKey, search]);

  const openDetails = async (id: number, trigger: HTMLButtonElement) => {
    const requestId = ++detailRequestSequence.current;
    detailTriggerRef.current = trigger;
    setViewingProduct(null);
    setDetailError(null);
    setDetailLoading(true);
    try {
      const response = await productsApi.getById(id);
      if (requestId === detailRequestSequence.current) {
        setViewingProduct(response.data.data);
      }
    } catch (err) {
      if (requestId !== detailRequestSequence.current) return;
      const message =
        err instanceof AxiosError
          ? (err.response?.data as { message?: string } | undefined)?.message
          : undefined;
      setDetailError(message ?? 'Could not load product details.');
    } finally {
      if (requestId === detailRequestSequence.current) setDetailLoading(false);
    }
  };

  const closeDetails = () => {
    detailRequestSequence.current += 1;
    setViewingProduct(null);
    setDetailError(null);
    setDetailLoading(false);
  };

  const lowStockOnPage = products.filter(
    (product) => product.quantityInStock <= product.reorderLevel,
  ).length;
  const firstRecord = pagination?.total
    ? (pagination.page - 1) * pagination.limit + 1
    : 0;
  const lastRecord = pagination
    ? Math.min(pagination.page * pagination.limit, pagination.total)
    : 0;

  const handleSaved = (message: string) => {
    setFormProduct(undefined);
    setSuccess(message);
    setPage(1);
    setRefreshKey((current) => current + 1);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <p className="text-sm text-[#596653]">Inventory management</p>
          <h1 className="mt-1 text-2xl font-bold text-[#294b38]">Products</h1>
          <p className="mt-1 text-sm text-[#596653]">
            Manage your inventory and keep track of stock.
          </p>
        </div>
        {canManage && (
          <button
            onClick={() => {
              setSuccess(null);
              setFormProduct((current) => current === undefined ? null : undefined);
            }}
            className="sf-button-primary"
          >
            {formProduct === undefined ? '+ Add Product' : 'Close ×'}
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <SummaryCard
          label="Products matching filters"
          value={loading ? '—' : pagination?.total ?? 0}
        />
        <SummaryCard
          label="Low stock on this page"
          value={loading ? '—' : lowStockOnPage}
          warning
        />
      </div>

      {referenceError && (
        <p className="rounded-xl border border-[#ecd9b4] bg-[#fbf0d9] p-3 text-sm text-[#8b6528]">
          {referenceError}
        </p>
      )}
      {success && (
        <p role="status" className="rounded-xl border border-[#d0dfcd] bg-[#e8f0e5] p-3 text-sm font-medium text-[#376b43]">
          {success}
        </p>
      )}

      {formProduct !== undefined && canManage && (
        <ProductForm
          key={formProduct?.id ?? 'new'}
          initialProduct={formProduct}
          categories={categories}
          suppliers={suppliers}
          onCancel={() => setFormProduct(undefined)}
          onSaved={handleSaved}
        />
      )}

      <section className="sf-panel overflow-hidden">
        <div className="flex flex-col justify-between gap-4 border-b border-[#e3e0d4] p-5 xl:flex-row xl:items-center">
          <div>
            <h2 className="text-lg font-bold text-[#294b38]">All Products</h2>
            <p className="mt-1 text-xs text-[#596653]">
              Showing {loading ? '—' : `${firstRecord}–${lastRecord} of ${pagination?.total ?? 0}`} products
            </p>
          </div>
          <div className="grid gap-3 sm:grid-cols-3 xl:w-[min(100%,800px)]">
            <input
              aria-label="Search product name or SKU"
              value={search}
              onChange={(event) => {
                setPage(1);
                setSearch(event.target.value);
              }}
              placeholder="Search name or SKU..."
              className="sf-field w-full py-3"
            />
            <select
              aria-label="Filter by category"
              value={categoryId}
              onChange={(event) => {
                setPage(1);
                setCategoryId(event.target.value);
              }}
              className="rounded-xl border border-[#dcd9ca] bg-[#f1efe5] px-3 py-3 text-sm text-[#294b38] outline-none focus:border-[#547b5d]"
            >
              <option value="">All categories</option>
              {categories.map((category) => (
                <option key={category.id} value={category.id}>{category.name}</option>
              ))}
            </select>
            <select
              aria-label="Filter by stock status"
              value={stockStatus}
              onChange={(event) => {
                setPage(1);
                setStockStatus(event.target.value as StockStatus);
              }}
              className="rounded-xl border border-[#dcd9ca] bg-[#f1efe5] px-3 py-3 text-sm text-[#294b38] outline-none focus:border-[#547b5d]"
            >
              <option value="ALL">All stock statuses</option>
              <option value="LOW_STOCK">Low stock</option>
              <option value="IN_STOCK">In stock</option>
            </select>
          </div>
        </div>

        {loading ? (
          <div role="status" aria-busy="true" className="p-12 text-center text-sm text-[#596653]">Loading products...</div>
        ) : error ? (
          <div className="p-10 text-center">
            <p className="text-sm text-red-700">{error}</p>
            <button onClick={() => void loadProducts()} className="sf-button-primary mt-3">
              Try again
            </button>
          </div>
        ) : products.length === 0 ? (
          <div className="p-12 text-center">
            <div className="text-4xl text-[#9aa28f]">▦</div>
            <h3 className="mt-3 font-semibold text-[#294b38]">No products found</h3>
            <p className="mt-1 text-sm text-[#596653]">
              {search || categoryId || stockStatus !== 'ALL'
                ? 'Try adjusting your search or filters.'
                : 'Add your first product to get started.'}
            </p>
            {!search && !categoryId && stockStatus === 'ALL' && canManage && (
              <button onClick={() => setFormProduct(null)} className="mt-4 rounded-lg bg-[#315d43] px-4 py-2 text-sm font-medium text-white">
                + Add Product
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[980px] text-left text-sm">
              <thead className="bg-[#eeece2] text-xs uppercase tracking-wider text-[#596653]">
                <tr>
                  <th className="px-5 py-4 font-semibold">Product</th>
                  <th className="px-5 py-4 font-semibold">SKU</th>
                  <th className="px-5 py-4 font-semibold">Category</th>
                  <th className="px-5 py-4 text-right font-semibold">Price</th>
                  <th className="px-5 py-4 text-right font-semibold">Stock</th>
                  <th className="px-5 py-4 text-center font-semibold">Status</th>
                  <th className="px-5 py-4 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e7e4d8]">
                {products.map((product) => {
                  const isLowStock = product.quantityInStock <= product.reorderLevel;
                  return (
                    <tr key={product.id} className="transition hover:bg-[#f0eee5]">
                      <td className="px-5 py-4 font-semibold text-[#294b38]">{product.name}</td>
                      <td className="px-5 py-4 font-mono text-xs text-[#596653]">{product.sku}</td>
                      <td className="px-5 py-4 text-[#596653]">{product.category?.name ?? '—'}</td>
                      <td className="px-5 py-4 text-right font-semibold text-[#294b38]">{inr(Number(product.unitPrice))}</td>
                      <td className="px-5 py-4 text-right font-semibold text-[#294b38]">{product.quantityInStock}</td>
                      <td className="px-5 py-4 text-center">
                        <span className={`inline-flex rounded-full border px-3 py-1 text-xs font-semibold ${isLowStock ? 'border-[#ecd9b4] bg-[#fbf0d9] text-[#a66b19]' : 'border-[#d0dfcd] bg-[#e8f0e5] text-[#376b43]'}`}>
                          {isLowStock ? 'Low Stock' : 'In Stock'}
                        </span>
                      </td>
                      <td className="space-x-2 px-5 py-4 text-right">
                        <button type="button" onClick={(event) => void openDetails(product.id, event.currentTarget)} disabled={detailLoading} className="rounded-lg border border-[#cbd8c8] bg-[#e9eee5] px-3 py-2 text-xs font-semibold text-[#315d43] hover:bg-[#dfe8da] disabled:opacity-50">
                          View
                        </button>
                        {canManage && (
                          <button type="button" onClick={() => setFormProduct(product)} className="rounded-lg bg-[#315d43] px-3 py-2 text-xs font-semibold text-white hover:bg-[#254b38]">
                            Edit
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {!loading && !error && pagination && pagination.total > 0 && (
          <div className="flex flex-col justify-between gap-3 border-t border-[#e3e0d4] px-5 py-4 sm:flex-row sm:items-center">
            <p className="text-xs text-[#596653]">
              Showing {firstRecord}–{lastRecord} of {pagination.total} products
            </p>
            {pagination.totalPages > 1 && (
              <div className="flex items-center gap-2">
                <button
                  disabled={pagination.page <= 1}
                  onClick={() => setPage((current) => Math.max(1, current - 1))}
                  className="rounded-lg border border-[#dcd9ca] bg-[#f1efe5] px-4 py-2 text-sm text-[#294b38] disabled:opacity-40"
                >
                  Previous
                </button>
                <span className="text-xs text-[#596653]">Page {pagination.page} of {pagination.totalPages}</span>
                <button
                  disabled={pagination.page >= pagination.totalPages}
                  onClick={() => setPage((current) => Math.min(pagination.totalPages, current + 1))}
                  className="rounded-lg bg-[#315d43] px-4 py-2 text-sm text-white disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            )}
          </div>
        )}
      </section>

      {(detailLoading || detailError || viewingProduct) && (
        <Modal title="Product details" onClose={closeDetails} returnFocus={() => detailTriggerRef.current} className="max-w-xl">
          {detailLoading ? (
            <p role="status" aria-busy="true" className="p-10 text-center text-sm text-[#596653]">Loading product details...</p>
          ) : detailError ? (
            <p role="alert" className="p-6 text-sm text-[#84342a]">{detailError}</p>
          ) : viewingProduct ? (
            <div className="grid gap-3 p-4 sm:grid-cols-2 sm:p-6">
              <DetailValue label="Product" value={viewingProduct.name} />
              <DetailValue label="SKU" value={viewingProduct.sku} />
              <DetailValue label="Category" value={viewingProduct.category?.name ?? '—'} />
              <DetailValue label="Supplier" value={viewingProduct.supplier?.name ?? '—'} />
              <DetailValue label="Selling price" value={inr(Number(viewingProduct.unitPrice))} />
              {canManage && <DetailValue label="Cost price" value={inr(Number(viewingProduct.costPrice))} />}
              <DetailValue label="Quantity in stock" value={String(viewingProduct.quantityInStock)} />
              <DetailValue label="Reorder level" value={String(viewingProduct.reorderLevel)} />
              <div className="rounded-xl border border-[#e0ddcf] bg-[#f1efe5] p-3 sm:col-span-2">
                <p className="text-xs font-medium text-[#596653]">Description</p>
                <p className="mt-1 break-words text-sm font-semibold text-[#294b38]">{viewingProduct.description || '—'}</p>
              </div>
            </div>
          ) : null}
        </Modal>
      )}
    </div>
  );
}

function SummaryCard({
  label,
  value,
  warning = false,
}: {
  label: string;
  value: string | number;
  warning?: boolean;
}) {
  return (
    <div className="rounded-2xl border border-[#e0ddcf] bg-[#f8f6ef] p-6 shadow-[0_3px_8px_rgba(60,60,40,0.04)]">
      <p className="text-sm text-[#596653]">{label}</p>
      <p className={`mt-3 text-3xl font-bold ${warning ? 'text-[#b47b28]' : 'text-[#294b38]'}`}>
        {value}
      </p>
    </div>
  );
}

function DetailValue({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-[#e0ddcf] bg-[#f1efe5] p-3">
      <p className="text-xs text-[#596653]">{label}</p>
      <p className="mt-1 break-words text-sm font-semibold text-[#294b38]">{value}</p>
    </div>
  );
}

function ProductForm({
  initialProduct,
  categories,
  suppliers,
  onCancel,
  onSaved,
}: {
  initialProduct: Product | null;
  categories: Category[];
  suppliers: Supplier[];
  onCancel: () => void;
  onSaved: (message: string) => void;
}) {
  const [form, setForm] = useState(() => formValues(initialProduct));
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const setField = (field: keyof ProductFormState, value: string) => {
    setForm((current) => ({ ...current, [field]: value }));
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setSaving(true);
    const body = {
      sku: form.sku.trim(),
      name: form.name.trim(),
      description: form.description.trim() || null,
      unitPrice: Number(form.unitPrice),
      costPrice: Number(form.costPrice),
      reorderLevel: Number(form.reorderLevel),
      categoryId: form.categoryId ? Number(form.categoryId) : null,
      supplierId: form.supplierId ? Number(form.supplierId) : null,
      ...(initialProduct ? {} : { quantityInStock: Number(form.quantityInStock || 0) }),
    };

    try {
      if (initialProduct) {
        await productsApi.update(initialProduct.id, body);
        onSaved('Product updated successfully.');
      } else {
        await productsApi.create(body);
        onSaved('Product created successfully.');
      }
    } catch (err) {
      const message =
        err instanceof AxiosError
          ? (err.response?.data as { message?: string } | undefined)?.message
          : undefined;
      setError(message ?? 'Could not save product. Check the values and try again.');
    } finally {
      setSaving(false);
    }
  };

  const textField = (
    field: 'sku' | 'name' | 'description',
    label: string,
    required = false,
  ) => (
    <label className="block text-xs font-semibold text-[#687568]">
      {label}
      <input
        value={form[field]}
        onChange={(event) => setField(field, event.target.value)}
        required={required}
        maxLength={field === 'sku' ? 40 : field === 'name' ? 120 : 500}
        className="mt-1.5 w-full rounded-xl border border-[#dcd9ca] bg-[#f1efe5] px-3 py-2.5 text-sm text-[#294b38] outline-none focus:border-[#547b5d]"
      />
    </label>
  );

  const numberField = (
    field: 'unitPrice' | 'costPrice' | 'quantityInStock' | 'reorderLevel',
    label: string,
    integer: boolean,
  ) => (
    <label className="block text-xs font-semibold text-[#687568]">
      {label}
      <input
        type="number"
        min={0}
        max={integer ? MAX_INT : MAX_PRICE}
        step={integer ? 1 : 0.01}
        value={form[field]}
        onChange={(event) => setField(field, event.target.value)}
        required={field !== 'quantityInStock'}
        className="mt-1.5 w-full rounded-xl border border-[#dcd9ca] bg-[#f1efe5] px-3 py-2.5 text-sm text-[#294b38] outline-none focus:border-[#547b5d]"
      />
    </label>
  );

  return (
    <form onSubmit={submit} className="rounded-2xl border border-[#d9ddce] bg-[#f8f6ef] p-5 shadow-[0_4px_12px_rgba(60,60,40,0.05)]">
      <div className="mb-5">
        <h2 className="text-lg font-bold text-[#294b38]">
          {initialProduct ? 'Edit Product' : 'Add New Product'}
        </h2>
        <p className="mt-1 text-xs text-[#596653]">
          {initialProduct ? 'Update product details. Stock quantity is managed through orders.' : 'Enter product details and optional opening stock.'}
        </p>
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {textField('name', 'Product Name', true)}
        {textField('sku', 'SKU', true)}
        {numberField('unitPrice', 'Selling Price', false)}
        {numberField('costPrice', 'Cost Price', false)}
        {numberField('reorderLevel', 'Reorder Level', true)}
        {!initialProduct && numberField('quantityInStock', 'Opening Stock', true)}
        <label className="block text-xs font-semibold text-[#687568]">
          Category
          <select value={form.categoryId} onChange={(event) => setField('categoryId', event.target.value)} className="mt-1.5 w-full rounded-xl border border-[#dcd9ca] bg-[#f1efe5] px-3 py-2.5 text-sm text-[#294b38]">
            <option value="">No category</option>
            {categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
          </select>
        </label>
        <label className="block text-xs font-semibold text-[#687568]">
          Supplier
          <select value={form.supplierId} onChange={(event) => setField('supplierId', event.target.value)} className="mt-1.5 w-full rounded-xl border border-[#dcd9ca] bg-[#f1efe5] px-3 py-2.5 text-sm text-[#294b38]">
            <option value="">No supplier</option>
            {suppliers.map((supplier) => <option key={supplier.id} value={supplier.id}>{supplier.name}</option>)}
          </select>
        </label>
        <label className="block text-xs font-semibold text-[#687568] sm:col-span-2 lg:col-span-3">
          Description
          <textarea value={form.description} onChange={(event) => setField('description', event.target.value)} maxLength={500} rows={2} className="mt-1.5 w-full rounded-xl border border-[#dcd9ca] bg-[#f1efe5] px-3 py-2.5 text-sm text-[#294b38] outline-none focus:border-[#547b5d]" />
        </label>
      </div>
      {error && <p role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      <div className="mt-5 flex gap-2 border-t border-[#e4e1d6] pt-4">
        <button type="submit" disabled={saving} className="sf-button-primary">
          {saving ? 'Saving...' : initialProduct ? 'Save Changes' : 'Save Product'}
        </button>
        <button type="button" onClick={onCancel} disabled={saving} className="sf-button-secondary">
          Cancel
        </button>
      </div>
    </form>
  );
}
