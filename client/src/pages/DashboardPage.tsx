
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { dashboardApi } from '../api/resources';
import type { DashboardSummary } from '../types';

const inr = (n: number) =>
  '₹' + Number(n).toLocaleString('en-IN', { maximumFractionDigits: 2 });

const statusStyles: Record<string, string> = {
  PENDING: 'bg-[#fbf0d9] text-[#a66b19]',
  CONFIRMED: 'bg-[#e9eff7] text-[#45678d]',
  FULFILLED: 'bg-[#e8f0e5] text-[#376b43]',
  CANCELLED: 'bg-[#eeece6] text-[#77776e]',
};

function Stat({
  label,
  value,
  description,
  icon,
  accent,
}: {
  label: string;
  value: string;
  description: string;
  icon: string;
  accent: string;
}) {
  return (
    <div className="sf-panel p-5 transition-shadow hover:shadow-[0_6px_14px_rgba(48,61,43,0.09)]">
      <div className="flex items-center justify-between">
        <p className="text-sm font-semibold text-[#596653]">{label}</p>
        <div className={`w-10 h-10 rounded-xl flex items-center justify-center text-xl ${accent}`}>
          {icon}
        </div>
      </div>

      <h2 className="mt-4 text-2xl font-bold tracking-tight text-[#294333] sm:text-3xl">
        {value}
      </h2>

      <p className="mt-2 text-xs text-[#64695d]">{description}</p>
    </div>
  );
}

export default function DashboardPage() {
  const [data, setData] = useState<DashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await dashboardApi.summary();
      setData(response.data.data);
    } catch {
      setError('Could not load dashboard. Please try again.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  if (loading) {
    return (
      <div role="status" aria-label="Loading dashboard" aria-busy="true" className="space-y-6 animate-pulse">
        <div className="h-8 w-48 bg-[#e5e1d5] rounded-lg" />
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5">
          {[1, 2, 3, 4].map((item) => (
            <div key={item} className="h-36 bg-[#f0ede3] rounded-2xl" />
          ))}
        </div>
        <div className="h-64 bg-[#f0ede3] rounded-2xl" />
      </div>
    );
  }

  if (error) {
    return (
      <div role="alert" className="rounded-2xl border border-[#e5bcb1] bg-[#f8e9e4] p-6">
        <p className="font-semibold text-[#963e32]">{error}</p>
        <button
          onClick={() => setRefreshKey((current) => current + 1)}
          className="mt-3 rounded-lg px-2 py-1 text-sm font-semibold text-[#294b38] underline underline-offset-2"
        >
          Try again
        </button>
      </div>
    );
  }

  if (!data) {
    return (
      <div role="status" className="rounded-2xl border border-[#dedbcc] bg-[#f8f6ef] p-8 text-center">
        <h2 className="font-semibold text-[#294333]">Dashboard data is unavailable</h2>
        <p className="mt-2 text-sm text-[#64695d]">Refresh the page to try again.</p>
      </div>
    );
  }

  return (
    <div className="space-y-7">

      {/* Page heading */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <p className="text-sm text-[#8b897a]">Your business overview</p>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#294333] mt-1">
            Dashboard
          </h1>
          <p className="text-sm text-[#8b897a] mt-2">
            Here's what's happening with your inventory.
          </p>
        </div>

        <Link
          to="/orders"
          className="sf-button-primary gap-2 py-3"
        >
          <span className="text-lg">+</span>
          Create Order
        </Link>
      </div>

      {/* Statistics */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <Stat
          label="Total Products"
          value={String(data.totalProducts)}
          description="Active products across inventory"
          icon="▦"
          accent="bg-[#e4ecdf] text-[#315b40]"
        />

        <Stat
          label="Low Stock"
          value={String(data.lowStockCount)}
          description="Active products at or below reorder level"
          icon="⚠"
          accent="bg-[#f5ead3] text-[#9b722e]"
        />

        <Stat
          label="Stock Value"
          value={data.stockValue === null ? 'Restricted' : inr(Number(data.stockValue))}
          description="On-hand units valued at product cost"
          icon="₹"
          accent="bg-[#e4e9ef] text-[#526b84]"
        />

        <Stat
          label="Sales Revenue"
          value={inr(Number(data.salesRevenue))}
          description={`${data.salesOrders} fulfilled sales`}
          icon="↗"
          accent="bg-[#e8e4ef] text-[#75618e]"
        />
        <Stat
          label="Purchase Total"
          value={data.purchaseTotal === null ? 'Restricted' : inr(Number(data.purchaseTotal))}
          description={`${data.purchaseOrders} fulfilled purchases`}
          icon="↓"
          accent="bg-[#e9eff7] text-[#45678d]"
        />
      </div>

      {/* Main content */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">

        {/* Top products */}
        <section className="sf-panel overflow-hidden xl:col-span-2">

          <div className="p-5 border-b border-[#e8e4d8] flex items-center justify-between">
            <div>
              <h2 className="font-bold text-[#294333]">
                Top Selling Products
              </h2>
              <p className="text-xs text-[#596653] mt-1">
                Ranked by units from fulfilled sales
              </p>
            </div>

            <Link
              to="/products"
              className="text-xs font-semibold text-[#42684c] hover:underline"
            >
              View products →
            </Link>
          </div>

          {data.topProducts.length === 0 ? (
            <div className="py-14 text-center">
              <div className="text-3xl mb-3">▦</div>
              <p className="text-sm font-medium text-[#596653]">
                No completed sales yet
              </p>
              <p className="text-xs text-[#999789] mt-1">
                Products appear after their sales are fulfilled.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[480px] text-sm">
                <thead className="bg-[#f0ede3] text-[#596653]">
                  <tr>
                    <th className="px-5 py-3 text-left font-medium">Product</th>
                    <th className="px-5 py-3 text-right font-medium">Units Sold</th>
                    <th className="px-5 py-3 text-right font-medium">Revenue</th>
                  </tr>
                </thead>

                <tbody>
                  {data.topProducts.map((p, index) => (
                    <tr
                      key={p.id}
                      className="border-t border-[#ebe7dc] hover:bg-[#f2f0e7] transition"
                    >
                      <td className="px-5 py-4">
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 rounded-lg bg-[#e5ecdf] flex items-center justify-center text-[#315b40] font-bold">
                            {index + 1}
                          </div>
                          <span className="font-medium text-[#39483b]">
                            {p.name}
                          </span>
                        </div>
                      </td>

                      <td className="px-5 py-4 text-right text-[#596653]">
                        {p.unitsSold}
                      </td>

                      <td className="px-5 py-4 text-right font-semibold text-[#315b40]">
                        {inr(Number(p.revenue))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Quick actions */}
        <section className="bg-[#294b37] rounded-2xl p-6 text-[#f5f1e7] shadow-md">
          <p className="text-xs uppercase tracking-widest text-[#c2d0bd]">
            Quick Actions
          </p>

          <h2 className="text-xl font-bold mt-2">
            Manage your business
          </h2>

          <p className="text-sm text-[#d1dbce] mt-2 leading-relaxed">
            Manage products and orders from one place.
          </p>

          <div className="space-y-3 mt-7">
            <Link
              to="/products"
              className="flex items-center justify-between bg-[#f5f1e7] text-[#294b37] rounded-xl p-4 hover:bg-white transition"
            >
              <div>
                <p className="font-semibold text-sm">Manage Products</p>
                <p className="text-xs text-[#818778] mt-1">
                  Add and update inventory
                </p>
              </div>
              <span className="text-xl">→</span>
            </Link>

            <Link
              to="/orders"
              className="flex items-center justify-between bg-[#41664b] border border-[#66816a] rounded-xl p-4 hover:bg-[#4b7355] transition"
            >
              <div>
                <p className="font-semibold text-sm text-white">
                  Manage Orders
                </p>
                <p className="text-xs text-[#d1dbce] mt-1">
                  View purchases and sales
                </p>
              </div>
              <span className="text-xl">→</span>
            </Link>
          </div>

          <div className="mt-7 pt-5 border-t border-[#55715b]">
            <p className="text-xs text-[#d1dbce]">
              Inventory management made simple.
            </p>
          </div>
        </section>
      </div>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        <section className="sf-panel overflow-hidden">
          <div className="flex items-center justify-between border-b border-[#e8e4d8] p-5">
            <div>
              <h2 className="font-bold text-[#294333]">Low-stock alerts</h2>
              <p className="mt-1 text-xs text-[#596653]">
                {data.lowStockCount} active {data.lowStockCount === 1 ? 'product needs' : 'products need'} attention
              </p>
            </div>
            <Link to="/products" className="text-xs font-semibold text-[#42684c] hover:underline">
              Review inventory →
            </Link>
          </div>
          {data.lowStockProducts.length === 0 ? (
            <p className="p-8 text-center text-sm text-[#596653]">
              All active products are above their reorder levels.
            </p>
          ) : (
            <ul className="divide-y divide-[#ebe7dc]">
              {data.lowStockProducts.map((product) => (
                <li key={product.id} className="flex items-center justify-between gap-4 px-5 py-4">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-[#39483b]">{product.name}</p>
                    <p className="mt-1 font-mono text-xs text-[#596653]">{product.sku}</p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="text-sm font-bold text-[#a66b19]">
                      {product.quantityInStock} left
                    </p>
                    <p className="text-xs text-[#596653]">Reorder at {product.reorderLevel}</p>
                  </div>
                </li>
              ))}
            </ul>
          )}
          {data.lowStockCount > data.lowStockProducts.length && (
            <p className="border-t border-[#ebe7dc] px-5 py-3 text-xs text-[#596653]">
              Showing {data.lowStockProducts.length} of {data.lowStockCount} low-stock products.
            </p>
          )}
        </section>

        <section className="sf-panel overflow-hidden">
          <div className="flex items-center justify-between border-b border-[#e8e4d8] p-5">
            <div>
              <h2 className="font-bold text-[#294333]">Recent orders</h2>
              <p className="mt-1 text-xs text-[#596653]">Latest activity across sales and purchases</p>
            </div>
            <Link to="/orders" className="text-xs font-semibold text-[#42684c] hover:underline">
              View orders →
            </Link>
          </div>
          {data.recentOrders.length === 0 ? (
            <p className="p-8 text-center text-sm text-[#596653]">No orders have been recorded yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[440px] text-sm">
                <thead className="bg-[#f0ede3] text-xs text-[#596653]">
                  <tr>
                    <th className="px-4 py-3 text-left font-medium">Order</th>
                    <th className="px-4 py-3 text-left font-medium">Type / Status</th>
                    <th className="px-4 py-3 text-right font-medium">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {data.recentOrders.map((order) => (
                    <tr key={order.id} className="border-t border-[#ebe7dc] hover:bg-[#f2f0e7]">
                      <td className="px-4 py-3">
                        <p className="font-mono text-xs font-semibold text-[#294333]">{order.orderNumber}</p>
                        <p className="mt-1 text-xs text-[#596653]">
                          {new Date(order.createdAt).toLocaleDateString('en-IN')}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <span className={`mr-1 inline-flex rounded-lg px-2 py-1 text-[10px] font-semibold ${order.type === 'SALE' ? 'bg-[#e8f0e5] text-[#376b43]' : 'bg-[#e9eff7] text-[#45678d]'}`}>
                          {order.type === 'SALE' ? 'Sale' : 'Purchase'}
                        </span>
                        <span className={`inline-flex rounded-lg px-2 py-1 text-[10px] font-semibold ${statusStyles[order.status]}`}>
                          {order.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right font-semibold text-[#315b40]">
                        {order.totalAmount === null
                          ? 'Restricted'
                          : inr(Number(order.totalAmount))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}