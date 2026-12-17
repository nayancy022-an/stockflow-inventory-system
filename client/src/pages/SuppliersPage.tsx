import { AxiosError } from 'axios';
import { FormEvent, useEffect, useMemo, useState } from 'react';
import { suppliersApi } from '../api/resources';
import { useAuth } from '../auth/AuthContext';
import type { Supplier } from '../types';

type SupplierForm = {
  name: string;
  email: string;
  phone: string;
  address: string;
};

const emptyForm: SupplierForm = {
  name: '',
  email: '',
  phone: '',
  address: '',
};

export default function SuppliersPage() {
  const { user } = useAuth();
  const canManage = user?.role === 'ADMIN' || user?.role === 'MANAGER';
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [search, setSearch] = useState('');
  const [form, setForm] = useState<SupplierForm>(emptyForm);
  const [showForm, setShowForm] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [listError, setListError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const loadSuppliers = async () => {
    setLoading(true);
    setListError(null);
    try {
      const response = await suppliersApi.list();
      setSuppliers(response.data.data);
    } catch {
      setListError('Could not load suppliers. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadSuppliers();
  }, []);

  const filteredSuppliers = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    if (!query) return suppliers;
    return suppliers.filter((supplier) =>
      [supplier.name, supplier.email, supplier.phone, supplier.address]
        .some((value) => value?.toLocaleLowerCase().includes(query)),
    );
  }, [search, suppliers]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setFormError(null);
    setSuccess(null);
    const name = form.name.trim();
    const email = form.email.trim();
    const phone = form.phone.trim();

    if (name.length < 2) {
      setFormError('Supplier name must contain at least 2 characters.');
      return;
    }
    if (phone && !/^(?=.*\d)\+?[0-9\s().-]+$/.test(phone)) {
      setFormError('Enter a valid phone number.');
      return;
    }

    setSaving(true);
    try {
      const response = await suppliersApi.create({
        name,
        email: email || undefined,
        phone: phone || undefined,
        address: form.address.trim() || undefined,
      });
      const created = response.data.data;
      setSuppliers((current) =>
        [...current, created].sort((a, b) => a.name.localeCompare(b.name)),
      );
      setSearch('');
      setForm(emptyForm);
      setShowForm(false);
      setSuccess(`Supplier “${created.name}” created successfully.`);
    } catch (err) {
      const message =
        err instanceof AxiosError
          ? (err.response?.data as { message?: string } | undefined)?.message
          : undefined;
      setFormError(message ?? 'Could not create supplier. Check the details and try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <p className="text-sm text-[#596653]">Supplier directory</p>
          <h1 className="mt-1 text-2xl font-bold text-[#294b38]">Suppliers</h1>
          <p className="mt-1 text-sm text-[#596653]">
            Find and manage supplier contact information.
          </p>
        </div>
        {canManage && (
          <button
            type="button"
            onClick={() => {
              setFormError(null);
              setSuccess(null);
              setShowForm((current) => !current);
            }}
            className="sf-button-primary"
          >
            {showForm ? 'Close ×' : '+ Add Supplier'}
          </button>
        )}
      </div>

      {success && (
        <p role="status" className="rounded-xl border border-[#d0dfcd] bg-[#e8f0e5] p-3 text-sm font-medium text-[#376b43]">
          {success}
        </p>
      )}
      {showForm && canManage && (
        <form onSubmit={submit} className="rounded-2xl border border-[#d9ddce] bg-[#f8f6ef] p-5 shadow-[0_4px_12px_rgba(60,60,40,0.05)]">
          <h2 className="text-lg font-bold text-[#294b38]">Add Supplier</h2>
          <p className="mt-1 text-xs text-[#596653]">Supplier editing is not available in the existing API.</p>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <label className="text-xs font-semibold text-[#687568]">
              Supplier name *
              <input
                value={form.name}
                onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))}
                minLength={2}
                maxLength={120}
                required
                className="mt-1.5 w-full rounded-xl border border-[#dcd9ca] bg-[#f1efe5] px-3 py-2.5 text-sm text-[#294b38] outline-none focus:border-[#547b5d]"
              />
            </label>
            <label className="text-xs font-semibold text-[#687568]">
              Email
              <input
                type="email"
                value={form.email}
                onChange={(event) => setForm((current) => ({ ...current, email: event.target.value }))}
                maxLength={254}
                className="mt-1.5 w-full rounded-xl border border-[#dcd9ca] bg-[#f1efe5] px-3 py-2.5 text-sm text-[#294b38] outline-none focus:border-[#547b5d]"
              />
            </label>
            <label className="text-xs font-semibold text-[#687568]">
              Phone
              <input
                type="tel"
                value={form.phone}
                onChange={(event) => setForm((current) => ({ ...current, phone: event.target.value }))}
                maxLength={30}
                className="mt-1.5 w-full rounded-xl border border-[#dcd9ca] bg-[#f1efe5] px-3 py-2.5 text-sm text-[#294b38] outline-none focus:border-[#547b5d]"
              />
            </label>
            <label className="text-xs font-semibold text-[#687568]">
              Address
              <input
                value={form.address}
                onChange={(event) => setForm((current) => ({ ...current, address: event.target.value }))}
                maxLength={200}
                className="mt-1.5 w-full rounded-xl border border-[#dcd9ca] bg-[#f1efe5] px-3 py-2.5 text-sm text-[#294b38] outline-none focus:border-[#547b5d]"
              />
            </label>
          </div>
          {formError && (
            <p role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{formError}</p>
          )}
          <div className="mt-5 flex gap-2 border-t border-[#e4e1d6] pt-4">
            <button type="submit" disabled={saving} className="sf-button-primary">
              {saving ? 'Saving...' : 'Save Supplier'}
            </button>
            <button type="button" onClick={() => setShowForm(false)} disabled={saving} className="sf-button-secondary">
              Cancel
            </button>
          </div>
        </form>
      )}

      <section className="sf-panel overflow-hidden">
        <div className="flex flex-col justify-between gap-4 border-b border-[#e3e0d4] p-5 sm:flex-row sm:items-center">
          <div>
            <h2 className="text-lg font-bold text-[#294b38]">All Suppliers</h2>
            <p className="mt-1 text-xs text-[#596653]">
              {loading ? 'Loading supplier count...' : `${filteredSuppliers.length} of ${suppliers.length} suppliers`}
            </p>
          </div>
          <input
            aria-label="Search suppliers"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search name, email or phone..."
            className="sf-field w-full sm:max-w-sm"
          />
        </div>

        {loading ? (
          <div role="status" aria-busy="true" className="p-12 text-center text-sm text-[#596653]">Loading suppliers...</div>
        ) : listError && suppliers.length === 0 ? (
          <div role="alert" className="p-10 text-center">
            <p className="text-sm text-[#84342a]">{listError}</p>
            <button type="button" onClick={() => void loadSuppliers()} className="mt-3 min-h-10 rounded-lg border border-[#1e422f] bg-[#315d43] px-4 py-2 text-sm font-semibold text-white shadow-[0_2px_0_#193526] hover:bg-[#294f39]">
              Try again
            </button>
          </div>
        ) : filteredSuppliers.length === 0 ? (
          <div className="p-12 text-center">
            <h3 className="font-semibold text-[#294b38]">No suppliers found</h3>
            <p className="mt-1 text-sm text-[#596653]">
              {search ? 'Try another search.' : 'Add a supplier to use it in purchase orders.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[700px] text-left text-sm">
              <thead className="bg-[#eeece2] text-xs uppercase tracking-wider text-[#596653]">
                <tr>
                  <th className="px-5 py-4 font-semibold">Supplier</th>
                  <th className="px-5 py-4 font-semibold">Email</th>
                  <th className="px-5 py-4 font-semibold">Phone</th>
                  <th className="px-5 py-4 font-semibold">Address</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e7e4d8]">
                {filteredSuppliers.map((supplier) => (
                  <tr key={supplier.id} className="transition hover:bg-[#f0eee5]">
                    <td className="px-5 py-4 font-semibold text-[#294b38]">{supplier.name}</td>
                    <td className="px-5 py-4 text-[#596653]">{supplier.email || '—'}</td>
                    <td className="px-5 py-4 text-[#596653]">{supplier.phone || '—'}</td>
                    <td className="px-5 py-4 text-[#596653]">{supplier.address || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
