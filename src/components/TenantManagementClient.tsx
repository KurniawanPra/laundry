'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertCircle, Building2, CheckCircle2, ChevronDown, Edit2, ExternalLink,
  MapPin, Phone, Plus, Search, Store, Users, XCircle,
} from 'lucide-react';
import { Badge, Button, Card, Dialog, Input } from '@/components/ui';

type OwnedStore = { id: number; name: string; code: string; isActive?: boolean };

type StoreOwner = {
  id: number;
  name: string;
  email: string;
  tenantId: number | null;
  isActive: boolean;
  ownedStore?: OwnedStore | null;
};

type TenantItem = {
  id: number;
  name: string;
  slug: string;
  status: string;
  planId: number | null;
  storeCount: number;
};

type StoreItem = {
  id: number;
  tenantId: number | null;
  tenant?: Pick<TenantItem, 'id' | 'name' | 'slug' | 'status'> | null;
  code: string;
  name: string;
  address?: string | null;
  phone?: string | null;
  isActive: boolean;
  owner?: StoreOwner | null;
  stats?: {
    totalOrders: number;
    activeOrders: number;
    totalCustomers: number;
    totalServices: number;
    totalRevenue: number;
  };
  createdAt: string;
};

const money = (amount: number) =>
  new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(amount);

export default function TenantManagementClient({ view }: { view: 'stores' | 'owners' }) {
  const router = useRouter();
  const [stores, setStores] = useState<StoreItem[]>([]);
  const [tenants, setTenants] = useState<TenantItem[]>([]);
  const [owners, setOwners] = useState<StoreOwner[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  // Dialog state
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingStore, setEditingStore] = useState<StoreItem | null>(null);
  const [formSubmitting, setFormSubmitting] = useState(false);
  const [formError, setFormError] = useState('');

  // Form fields
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [phone, setPhone] = useState('');
  const [tenantId, setTenantId] = useState<string>('');
  const [isActive, setIsActive] = useState(true);

  const [ownerFormMode, setOwnerFormMode] = useState<'create' | 'edit' | null>(null);
  const [editingOwner, setEditingOwner] = useState<StoreOwner | null>(null);
  const [ownerTenantId, setOwnerTenantId] = useState('');
  const [ownerStoreId, setOwnerStoreId] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [ownerEmail, setOwnerEmail] = useState('');
  const [ownerPassword, setOwnerPassword] = useState('');
  const [ownerFormError, setOwnerFormError] = useState('');
  const [ownerSubmitting, setOwnerSubmitting] = useState(false);
  const [ownerStoreSelections, setOwnerStoreSelections] = useState<Record<number, string>>({});

  const fetchStores = useCallback(async () => {
    try {
      setLoading(true);
      const [resStores, resTenants, resOwners] = await Promise.all([
        fetch('/api/stores', { cache: 'no-store' }),
        fetch('/api/tenants', { cache: 'no-store' }),
        fetch('/api/stores/owners', { cache: 'no-store' }),
      ]);

      if (!resStores.ok) {
        const err = await resStores.json();
        throw new Error(err.error || 'Gagal memuat daftar toko.');
      }
      if (!resTenants.ok || !resOwners.ok) {
        const err = await (resTenants.ok ? resOwners : resTenants).json();
        throw new Error(err.error || 'Gagal memuat tenant atau akun Owner.');
      }

      const storesData = await resStores.json();
      const tenantsData = await resTenants.json();
      const ownersData = await resOwners.json();
      setStores(storesData);
      setTenants(tenantsData);
      setOwners(ownersData);
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Terjadi kesalahan sistem.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => { void fetchStores(); }, 0);
    return () => window.clearTimeout(timer);
  }, [fetchStores]);

  function openCreateDialog() {
    setEditingStore(null);
    setCode('');
    setName('');
    setAddress('');
    setPhone('');
    setTenantId(tenants[0] ? String(tenants[0].id) : '');
    setIsActive(true);
    setFormError('');
    setDialogOpen(true);
  }

  function openEditDialog(st: StoreItem) {
    setEditingStore(st);
    setCode(st.code);
    setName(st.name);
    setAddress(st.address || '');
    setPhone(st.phone || '');
    setTenantId(st.tenantId === null ? '' : String(st.tenantId));
    setIsActive(st.isActive);
    setFormError('');
    setDialogOpen(true);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormSubmitting(true);
    setFormError('');

    try {
      const payload = {
        code: code.trim().toUpperCase(),
        name: name.trim(),
        address: address.trim() || undefined,
        phone: phone.trim() || undefined,
        isActive,
        ...(!editingStore ? { tenantId: Number(tenantId) } : {}),
      };

      const url = editingStore ? `/api/stores/${editingStore.id}` : '/api/stores';
      const method = editingStore ? 'PATCH' : 'POST';

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const resData = await res.json();
      if (!res.ok) {
        throw new Error(resData.error || 'Gagal menyimpan data toko.');
      }

      setDialogOpen(false);
      await fetchStores();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Gagal memproses formulir.');
    } finally {
      setFormSubmitting(false);
    }
  }

  async function archiveStore(store: StoreItem) {
    if (!window.confirm(`Nonaktifkan cabang "${store.name}"? Data order dan riwayat tetap disimpan.`)) return;
    try {
      const response = await fetch(`/api/stores/${store.id}`, { method: 'DELETE' });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Gagal menonaktifkan cabang.');
      await fetchStores();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Gagal menonaktifkan cabang.');
    }
  }

  function openOwnerCreate() {
    setEditingOwner(null);
    setOwnerFormMode('create');
    setOwnerTenantId(tenants[0] ? String(tenants[0].id) : '');
    setOwnerStoreId('');
    setOwnerName('');
    setOwnerEmail('');
    setOwnerPassword('');
    setOwnerFormError('');
  }

  function openOwnerEdit(owner: StoreOwner) {
    setEditingOwner(owner);
    setOwnerFormMode('edit');
    setOwnerTenantId(owner.tenantId ? String(owner.tenantId) : '');
    setOwnerStoreId('');
    setOwnerName(owner.name);
    setOwnerEmail(owner.email);
    setOwnerPassword('');
    setOwnerFormError('');
  }

  async function saveOwner() {
    if (!ownerFormMode) return;
    setOwnerSubmitting(true);
    setOwnerFormError('');
    try {
      const isCreate = ownerFormMode === 'create';
      const response = await fetch(
        isCreate ? '/api/stores/owners' : `/api/stores/owners/${editingOwner?.id}`,
        {
          method: isCreate ? 'POST' : 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...(isCreate ? { storeId: Number(ownerStoreId) } : {}),
            name: ownerName.trim(),
            email: ownerEmail.trim(),
            ...(ownerPassword ? { password: ownerPassword } : {}),
          }),
        },
      );
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Gagal menyimpan akun Owner.');
      setOwnerFormMode(null);
      setEditingOwner(null);
      setOwnerPassword('');
      await fetchStores();
    } catch (caught) {
      setOwnerFormError(caught instanceof Error ? caught.message : 'Gagal menyimpan akun Owner.');
    } finally {
      setOwnerSubmitting(false);
    }
  }

  async function assignOwnerToStore(owner: StoreOwner) {
    const storeId = Number(ownerStoreSelections[owner.id]);
    if (!storeId) return;
    if (owner.ownedStore && owner.ownedStore.id !== storeId) {
      setError('Satu akun pemilik hanya dapat ditugaskan ke satu cabang. Lepaskan cabang saat ini terlebih dahulu.');
      return;
    }
    const store = stores.find((item) => item.id === storeId);
    if (!store) return;
    if (store.owner && store.owner.id !== owner.id &&
      !window.confirm(`Cabang ${store.name} sudah memiliki Owner ${store.owner.name}. Ganti penugasannya?`)) return;
    setOwnerSubmitting(true);
    try {
      const response = await fetch(`/api/stores/${storeId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ownerId: owner.id }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Gagal menetapkan Owner cabang.');
      await fetchStores();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Gagal menetapkan Owner cabang.');
    } finally {
      setOwnerSubmitting(false);
    }
  }

  async function unassignOwnerFromStore(owner: StoreOwner, store: OwnedStore) {
    if (!window.confirm(`Lepaskan ${owner.name} dari cabang ${store.name}?`)) return;
    setOwnerSubmitting(true);
    try {
      const response = await fetch(`/api/stores/${store.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ownerId: null }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Gagal melepas Owner dari cabang.');
      await fetchStores();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Gagal melepas Owner dari cabang.');
    } finally {
      setOwnerSubmitting(false);
    }
  }

  async function deactivateOwner(owner: StoreOwner) {
    if (!window.confirm(`Nonaktifkan akun Owner ${owner.name}? Sesi login dicabut dan cabang miliknya menjadi tanpa Owner.`)) return;
    setOwnerSubmitting(true);
    try {
      const response = await fetch(`/api/stores/owners/${owner.id}`, { method: 'DELETE' });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Gagal menonaktifkan akun Owner.');
      await fetchStores();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Gagal menonaktifkan akun Owner.');
    } finally {
      setOwnerSubmitting(false);
    }
  }

  async function activateOwner(owner: StoreOwner) {
    setOwnerSubmitting(true);
    try {
      const response = await fetch(`/api/stores/owners/${owner.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isActive: true }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Gagal mengaktifkan akun pemilik.');
      await fetchStores();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Gagal mengaktifkan akun pemilik.');
    } finally {
      setOwnerSubmitting(false);
    }
  }

  async function switchToStore(storeId: number) {
    try {
      const res = await fetch('/api/stores/select', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ storeId }),
      });
      if (!res.ok) throw new Error('Gagal beralih ke toko ini.');
      router.push('/');
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Gagal beralih ke toko.');
    }
  }

  const filteredStores = stores.filter((s) => {
    if (!search) return true;
    const q = search.toLowerCase();
    return (
      s.name.toLowerCase().includes(q) ||
      s.code.toLowerCase().includes(q) ||
      (s.address && s.address.toLowerCase().includes(q)) ||
      (s.owner && s.owner.name.toLowerCase().includes(q))
    );
  });
  const filteredOwners = owners.filter((owner) => {
    if (!search) return true;
    const query = search.toLowerCase();
    const tenantName = tenants.find((tenant) => tenant.id === owner.tenantId)?.name ?? '';
    return owner.name.toLowerCase().includes(query) ||
      owner.email.toLowerCase().includes(query) ||
      tenantName.toLowerCase().includes(query) ||
      (owner.ownedStore && `${owner.ownedStore.name} ${owner.ownedStore.code}`.toLowerCase().includes(query));
  });

  function renderOwnerStoreAssignments(owner: StoreOwner, instance: 'mobile' | 'desktop') {
    const tenantStores = stores.filter(
      (store) => store.tenantId === owner.tenantId && store.isActive,
    );
    const assignedStoreIds = new Set(owner.ownedStore ? [owner.ownedStore.id] : []);
    const storeSelectId = `owner-store-${owner.id}-${instance}`;

    return (
      <div className="space-y-3 rounded border border-neutral-200 bg-neutral-50 p-3 dark:border-neutral-700 dark:bg-neutral-900">
        {owner.ownedStore ? (
          <div className="flex items-center justify-between gap-3 rounded bg-white px-3 py-2 dark:bg-neutral-950">
            <span className="min-w-0 truncate">
              <span className="font-mono text-xs text-neutral-500">{owner.ownedStore.code}</span> {owner.ownedStore.name}
              {owner.ownedStore.isActive === false && <span className="ml-2 text-xs text-red-600">Nonaktif</span>}
            </span>
            {owner.isActive && (
              <Button
                variant="secondary"
                onClick={() => {
                  const assignedStore = owner.ownedStore;
                  if (assignedStore) void unassignOwnerFromStore(owner, assignedStore);
                }}
                disabled={ownerSubmitting}
                className="shrink-0 text-xs"
              >
                Lepas
              </Button>
            )}
          </div>
        ) : (
          <p className="text-sm text-neutral-500">Belum ditugaskan ke cabang.</p>
        )}

        {owner.isActive && !owner.ownedStore && tenantStores.length > 0 && (
          <div className="space-y-2 border-t border-neutral-200 pt-3 dark:border-neutral-700">
            <label htmlFor={storeSelectId} className="block text-xs font-semibold">
              Tambahkan penugasan cabang
            </label>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <select
                id={storeSelectId}
                value={ownerStoreSelections[owner.id] ?? ''}
                onChange={(event) => setOwnerStoreSelections((current) => ({ ...current, [owner.id]: event.target.value }))}
                disabled={ownerSubmitting}
                className="min-h-10 min-w-0 flex-1 rounded-[var(--radius-control)] border border-neutral-400 bg-white px-3 text-sm text-neutral-900 disabled:opacity-60 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100"
              >
                <option value="">Pilih cabang</option>
                {tenantStores
                  .filter((store) => !assignedStoreIds.has(store.id))
                  .map((store) => (
                    <option key={store.id} value={store.id}>
                      {store.name} ({store.code}){store.owner ? ` · Owner: ${store.owner.name}` : ''}
                    </option>
                  ))}
              </select>
              <Button
                variant="primary"
                onClick={() => void assignOwnerToStore(owner)}
                disabled={ownerSubmitting || !ownerStoreSelections[owner.id]}
                className="shrink-0"
              >
                Tetapkan
              </Button>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-neutral-900 dark:text-neutral-100">
            <Building2 className="text-cyan-700 dark:text-cyan-400" size={28} />
            {view === 'stores' ? 'Kelola Cabang & Toko' : 'Master Data Pemilik Cabang'}
          </h1>
          <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
            {view === 'stores'
              ? 'Kelola cabang toko, tenant SaaS, dan status operasionalnya.'
              : 'Kelola akun login pemilik dan penugasan mereka ke cabang dari satu master data.'}
          </p>
        </div>
        {view === 'stores' ? (
          <Button variant="primary" onClick={openCreateDialog} className="shrink-0">
            <Plus size={18} />
            Tambah Cabang Baru
          </Button>
        ) : (
          <Button variant="primary" onClick={openOwnerCreate} className="shrink-0">
            <Plus size={18} />
            Tambah Akun Pemilik
          </Button>
        )}
      </div>

      {error && (
        <div role="alert" className="flex items-center gap-2 rounded-[var(--radius-control)] border border-red-300 bg-red-50 p-4 text-sm text-red-900 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300">
          <AlertCircle size={18} />
          <span>{error}</span>
        </div>
      )}

      {view === 'stores' && (
      <>
      {/* Filter / Search Bar */}
      <div className="flex items-center gap-3">
        <div className="relative flex-1 max-w-md">
          <Search size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
          <input
            type="search"
            placeholder="Cari nama cabang, kode, atau pemilik..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="min-h-11 w-full rounded-[var(--radius-control)] border border-neutral-300 bg-white pl-9 pr-4 text-sm text-neutral-900 focus:border-cyan-600 focus:outline-none dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100"
          />
        </div>
      </div>

      {/* Loading & Empty States */}
      {loading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-48 animate-pulse rounded-[var(--radius-control)] bg-neutral-200 dark:bg-neutral-800" />
          ))}
        </div>
      ) : filteredStores.length === 0 ? (
        <Card className="p-8 text-center">
          <Store size={36} className="mx-auto text-neutral-400" />
          <h2 className="mt-3 font-semibold text-neutral-900 dark:text-neutral-100">
            {stores.length === 0 ? 'Belum ada cabang terdaftar' : 'Tidak ada cabang yang cocok'}
          </h2>
          <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
            {stores.length === 0
              ? 'Tambahkan cabang toko pertama Anda untuk memulai operasional.'
              : 'Coba ubah kata kunci pencarian.'}
          </p>
          {stores.length === 0 && (
            <Button variant="primary" onClick={openCreateDialog} className="mt-4">
              <Plus size={16} /> Tambah Cabang Sekarang
            </Button>
          )}
        </Card>
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {filteredStores.map((st) => (
            <Card key={st.id} className="flex flex-col justify-between overflow-hidden p-5 transition hover:shadow-md">
              <div className="space-y-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="rounded bg-cyan-100 px-2 py-0.5 text-xs font-bold text-cyan-900 dark:bg-cyan-950 dark:text-cyan-300">
                      {st.code}
                    </span>
                    <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
                      Tenant: {st.tenant?.name ?? 'Belum terhubung'}
                    </p>
                    <h2 className="mt-2 text-lg font-bold text-neutral-900 dark:text-neutral-100">
                      {st.name}
                    </h2>
                  </div>
                  {st.isActive ? (
                    <Badge tone="success" icon={CheckCircle2}>Aktif</Badge>
                  ) : (
                    <Badge tone="danger" icon={XCircle}>Nonaktif</Badge>
                  )}
                </div>

                <div className="space-y-1.5 text-xs text-neutral-600 dark:text-neutral-400">
                  {st.address && (
                    <p className="flex items-center gap-1.5 truncate">
                      <MapPin size={14} className="shrink-0 text-cyan-700 dark:text-cyan-400" />
                      <span className="truncate">{st.address}</span>
                    </p>
                  )}
                  {st.phone && (
                    <p className="flex items-center gap-1.5">
                      <Phone size={14} className="shrink-0 text-cyan-700 dark:text-cyan-400" />
                      <span>{st.phone}</span>
                    </p>
                  )}
                  <p className="flex items-center gap-1.5 text-neutral-700 dark:text-neutral-300">
                    <Users size={14} className="shrink-0 text-cyan-700 dark:text-cyan-400" />
                    <span>Pemilik:</span>
                    <span className="font-semibold">{st.owner?.name ?? 'Belum ditentukan'}</span>
                  </p>
                </div>

                {st.stats && (
                  <div className="grid grid-cols-2 gap-2 border-t border-neutral-200 pt-3 dark:border-neutral-800">
                    <div className="rounded bg-neutral-50 p-2 dark:bg-neutral-800/50">
                      <p className="text-[11px] text-neutral-500 dark:text-neutral-400">Total Omset</p>
                      <p className="text-xs font-bold tabular-nums text-neutral-900 dark:text-neutral-100">
                        {money(st.stats.totalRevenue)}
                      </p>
                    </div>
                    <div className="rounded bg-neutral-50 p-2 dark:bg-neutral-800/50">
                      <p className="text-[11px] text-neutral-500 dark:text-neutral-400">Pesanan Aktif</p>
                      <p className="text-xs font-bold tabular-nums text-neutral-900 dark:text-neutral-100">
                        {st.stats.activeOrders} <span className="text-[10px] font-normal text-neutral-400">/ {st.stats.totalOrders}</span>
                      </p>
                    </div>
                  </div>
                )}
              </div>

              <div className="mt-5 flex items-center justify-between gap-2 border-t border-neutral-200 pt-4 dark:border-neutral-800">
                <Button
                  variant="secondary"
                  onClick={() => openEditDialog(st)}
                  className="text-xs"
                >
                  <Edit2 size={14} />
                  Edit
                </Button>
                {st.isActive ? (
                  <>
                    <Button
                      variant="primary"
                      onClick={() => switchToStore(st.id)}
                      className="text-xs"
                    >
                      <ExternalLink size={14} />
                      Buka
                    </Button>
                    <Button variant="danger" onClick={() => void archiveStore(st)} className="text-xs">
                      Hapus
                    </Button>
                  </>
                ) : (
                  <span className="text-xs text-neutral-500">Nonaktif</span>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* Modal Dialog Form */}
      <Dialog
        open={dialogOpen}
        title={editingStore ? `Edit Cabang: ${editingStore.name}` : 'Tambah Cabang Baru'}
        onClose={() => setDialogOpen(false)}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {formError && (
            <div role="alert" className="rounded-md border border-red-300 bg-red-50 p-3 text-xs text-red-900 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300">
              {formError}
            </div>
          )}

          <div>
            <label htmlFor="store-tenant" className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
              Tenant SaaS *
            </label>
            <select
              id="store-tenant"
              required
              disabled={Boolean(editingStore)}
              value={tenantId}
              onChange={(event) => {
                setTenantId(event.target.value);
              }}
              className="mt-1 min-h-11 w-full rounded-[var(--radius-control)] border border-neutral-400 bg-white px-3 text-sm text-neutral-900 focus:border-cyan-600 disabled:opacity-70 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100"
            >
              <option value="" disabled>Pilih tenant SaaS</option>
              {tenants.map((tenant) => (
                <option key={tenant.id} value={tenant.id}>
                  {tenant.name} ({tenant.slug}) · {tenant.status}
                </option>
              ))}
            </select>
            {editingStore && (
              <p className="mt-1 text-xs text-neutral-500">Tenant tidak dapat diganti agar data operasional tetap terisolasi.</p>
            )}
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label htmlFor="store-code" className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                Kode Cabang *
              </label>
              <Input
                id="store-code"
                required
                maxLength={10}
                placeholder="mis. PST / BDG"
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                className="mt-1 font-mono uppercase"
              />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="store-name" className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                Nama Toko / Cabang *
              </label>
              <Input
                id="store-name"
                required
                maxLength={191}
                placeholder="mis. Laundry Cabang Tebet"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="mt-1"
              />
            </div>
          </div>

          <div>
            <label htmlFor="store-address" className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
              Alamat Lengkap
            </label>
            <Input
              id="store-address"
              placeholder="mis. Jl. Tebet Raya No. 45"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="mt-1"
            />
          </div>

          <div>
            <label htmlFor="store-phone" className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
              Nomor Telepon
            </label>
            <Input
              id="store-phone"
              type="tel"
              placeholder="mis. 081234567890"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="mt-1"
            />
          </div>

          <div className="flex items-center gap-2 pt-2">
            <input
              type="checkbox"
              id="store-is-active"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
              className="h-4 w-4 rounded border-neutral-400 text-cyan-600 focus:ring-cyan-500"
            />
            <label htmlFor="store-is-active" className="text-sm font-medium text-neutral-800 dark:text-neutral-200">
              Cabang Aktif Beroperasi
            </label>
          </div>

          <div className="mt-6 flex justify-end gap-3 border-t border-neutral-200 pt-4 dark:border-neutral-800">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setDialogOpen(false)}
              disabled={formSubmitting}
            >
              Batal
            </Button>
            <Button type="submit" variant="primary" disabled={formSubmitting}>
              {formSubmitting ? 'Menyimpan...' : editingStore ? 'Simpan Perubahan' : 'Buat Cabang'}
            </Button>
          </div>
        </form>
      </Dialog>

      </>
      )}

      {view === 'owners' && (
        <>
          <div className="flex items-center gap-3">
            <div className="relative flex-1 max-w-md">
              <Search size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
              <input
                type="search"
                placeholder="Cari nama, email, tenant, atau cabang..."
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                className="min-h-11 w-full rounded-[var(--radius-control)] border border-neutral-300 bg-white pl-9 pr-4 text-sm text-neutral-900 focus:border-cyan-600 focus:outline-none dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100"
              />
            </div>
          </div>

          {loading ? (
            <>
              <div className="grid gap-3 md:hidden">
                {[0, 1, 2].map((item) => (
                  <div key={item} className="h-48 animate-pulse rounded-[var(--radius-control)] bg-neutral-100 dark:bg-neutral-900" />
                ))}
              </div>
              <div className="hidden overflow-hidden rounded-[var(--radius-control)] border border-neutral-200 dark:border-neutral-800 md:block">
                {[0, 1, 2].map((item) => (
                  <div key={item} className="h-16 animate-pulse border-b border-neutral-200 bg-neutral-100 dark:border-neutral-800 dark:bg-neutral-900" />
                ))}
              </div>
            </>
          ) : filteredOwners.length === 0 ? (
            <Card className="p-8 text-center">
              <Users size={36} className="mx-auto text-neutral-400" />
              <h2 className="mt-3 font-semibold text-neutral-900 dark:text-neutral-100">
                {owners.length === 0 ? 'Belum ada data pemilik' : 'Tidak ada pemilik yang cocok'}
              </h2>
              <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
                {owners.length === 0
                  ? 'Buat akun pemilik cabang di sini. Akun dan penugasannya dikelola dari satu master data.'
                  : 'Coba ubah kata kunci pencarian.'}
              </p>
              {owners.length === 0 && (
                <Button variant="primary" onClick={openOwnerCreate} className="mt-4">
                  <Plus size={16} /> Tambah Akun Pemilik
                </Button>
              )}
            </Card>
          ) : (
            <>
              <div className="grid gap-3 md:hidden">
                {filteredOwners.map((owner) => {
                  const tenantName = tenants.find((tenant) => tenant.id === owner.tenantId)?.name ?? 'Tenant tidak diketahui';
                  return (
                    <Card key={owner.id} className="space-y-4 p-4">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <h2 className="break-words font-semibold text-neutral-900 dark:text-neutral-100">{owner.name}</h2>
                          <p className="mt-1 break-all text-sm text-neutral-600 dark:text-neutral-400">{owner.email}</p>
                        </div>
                        <Badge tone={owner.isActive ? 'success' : 'danger'}>
                          {owner.isActive ? 'Aktif' : 'Nonaktif'}
                        </Badge>
                      </div>
                      <p className="text-sm text-neutral-600 dark:text-neutral-400">
                        <span className="font-medium text-neutral-800 dark:text-neutral-200">Tenant:</span> {tenantName}
                      </p>
                      <div>
                        <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-neutral-500">Cabang</p>
                        {renderOwnerStoreAssignments(owner, 'mobile')}
                      </div>
                      <div className="flex flex-wrap gap-2 border-t border-neutral-200 pt-3 dark:border-neutral-800">
                        <Button variant="secondary" onClick={() => openOwnerEdit(owner)} className="text-xs">
                          <Edit2 size={14} /> Edit
                        </Button>
                        {owner.isActive ? (
                          <Button
                            variant="danger"
                            onClick={() => void deactivateOwner(owner)}
                            disabled={ownerSubmitting}
                            className="text-xs"
                          >
                            Nonaktifkan
                          </Button>
                        ) : (
                          <Button
                            variant="primary"
                            onClick={() => void activateOwner(owner)}
                            disabled={ownerSubmitting}
                            className="text-xs"
                          >
                            Aktifkan
                          </Button>
                        )}
                      </div>
                    </Card>
                  );
                })}
              </div>

              <div className="hidden overflow-x-auto rounded-[var(--radius-control)] border border-neutral-200 dark:border-neutral-800 md:block">
              <table className="w-full min-w-[760px] divide-y divide-neutral-200 dark:divide-neutral-800">
                <thead className="bg-neutral-50 text-left text-xs font-semibold uppercase tracking-wide text-neutral-600 dark:bg-neutral-900 dark:text-neutral-400">
                  <tr>
                    <th scope="col" className="px-4 py-3">Pemilik</th>
                    <th scope="col" className="px-4 py-3">Email login</th>
                    <th scope="col" className="px-4 py-3">Tenant</th>
                    <th scope="col" className="px-4 py-3">Detail cabang</th>
                    <th scope="col" className="px-4 py-3">Status</th>
                    <th scope="col" className="px-4 py-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-200 bg-white text-sm dark:divide-neutral-800 dark:bg-neutral-950">
                  {filteredOwners.map((owner) => {
                    const tenantName = tenants.find((tenant) => tenant.id === owner.tenantId)?.name ?? 'Tenant tidak diketahui';
                    return (
                      <tr key={owner.id} className="align-top text-neutral-800 dark:text-neutral-200">
                        <th scope="row" className="px-4 py-4 text-left font-semibold">{owner.name}</th>
                        <td className="px-4 py-4">{owner.email}</td>
                        <td className="px-4 py-4">{tenantName}</td>
                        <td className="px-4 py-4">
                          <details className="group min-w-48">
                            <summary className="flex cursor-pointer list-none items-center justify-between gap-2 font-medium text-cyan-700 hover:text-cyan-900 dark:text-cyan-400 dark:hover:text-cyan-300">
                              <span>{owner.ownedStore ? '1 cabang' : '0 cabang'} · Lihat detail</span>
                              <ChevronDown size={16} className="shrink-0 transition-transform group-open:rotate-180" />
                            </summary>
                            <div className="mt-3 min-w-64">
                              {renderOwnerStoreAssignments(owner, 'desktop')}
                            </div>
                          </details>
                        </td>
                        <td className="px-4 py-4">
                          <Badge tone={owner.isActive ? 'success' : 'danger'}>
                            {owner.isActive ? 'Aktif' : 'Nonaktif'}
                          </Badge>
                        </td>
                        <td className="px-4 py-4">
                          <div className="flex justify-end gap-2">
                            <Button variant="secondary" onClick={() => openOwnerEdit(owner)} className="text-xs">
                              <Edit2 size={14} /> Edit
                            </Button>
                            {owner.isActive ? (
                              <Button
                                variant="danger"
                                onClick={() => void deactivateOwner(owner)}
                                disabled={ownerSubmitting}
                                className="text-xs"
                              >
                                Nonaktifkan
                              </Button>
                            ) : (
                              <Button
                                variant="primary"
                                onClick={() => void activateOwner(owner)}
                                disabled={ownerSubmitting}
                                className="text-xs"
                              >
                                Aktifkan
                              </Button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              </div>
            </>
          )}
        </>
      )}

      <Dialog
        open={ownerFormMode !== null}
        title={ownerFormMode === 'create' ? 'Tambah Data Pemilik' : 'Edit Data Pemilik'}
        onClose={() => {
          setOwnerFormMode(null);
          setEditingOwner(null);
        }}
      >
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void saveOwner();
          }}
          className="space-y-4"
        >
          {ownerFormError && (
            <div role="alert" className="rounded-md border border-red-300 bg-red-50 p-3 text-xs text-red-900 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300">
              {ownerFormError}
            </div>
          )}
          {ownerFormMode === 'create' && (
            <>
              <div>
                <label htmlFor="owner-tenant" className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">Tenant SaaS *</label>
                <select
                  id="owner-tenant"
                  required
                  value={ownerTenantId}
                  onChange={(event) => {
                    setOwnerTenantId(event.target.value);
                    setOwnerStoreId('');
                  }}
                  className="mt-1 min-h-11 w-full rounded-[var(--radius-control)] border border-neutral-400 bg-white px-3 text-sm text-neutral-900 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100"
                >
                  <option value="">Pilih tenant</option>
                  {tenants.map((tenant) => <option key={tenant.id} value={tenant.id}>{tenant.name}</option>)}
                </select>
              </div>
              <div>
                <label htmlFor="owner-store" className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">Cabang penugasan *</label>
                <select
                  id="owner-store"
                  required
                  value={ownerStoreId}
                  onChange={(event) => setOwnerStoreId(event.target.value)}
                  disabled={!ownerTenantId}
                  className="mt-1 min-h-11 w-full rounded-[var(--radius-control)] border border-neutral-400 bg-white px-3 text-sm text-neutral-900 disabled:opacity-60 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100"
                >
                  <option value="">Pilih cabang aktif</option>
                  {stores
                    .filter((store) => store.tenantId === Number(ownerTenantId) && store.isActive)
                    .map((store) => (
                      <option key={store.id} value={store.id}>
                        {store.name} ({store.code}){store.owner ? ` · Owner: ${store.owner.name}` : ''}
                      </option>
                    ))}
                </select>
              </div>
            </>
          )}
          {ownerFormMode === 'edit' && editingOwner && (
            <p className="text-sm text-neutral-600 dark:text-neutral-300">
              Tenant akun ini: <strong>{tenants.find((tenant) => tenant.id === editingOwner.tenantId)?.name ?? 'Tidak diketahui'}</strong>
            </p>
          )}
          <div>
            <label htmlFor="owner-name" className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">Nama pemilik *</label>
            <Input id="owner-name" required value={ownerName} onChange={(event) => setOwnerName(event.target.value)} />
          </div>
          <div>
            <label htmlFor="owner-email" className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">Email login *</label>
            <Input id="owner-email" type="email" required value={ownerEmail} onChange={(event) => setOwnerEmail(event.target.value)} />
          </div>
          <div>
            <label htmlFor="owner-password" className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
              {ownerFormMode === 'create' ? 'Kata sandi awal (min. 12 karakter) *' : 'Kata sandi baru (kosongkan jika tidak diubah)'}
            </label>
            <Input
              id="owner-password"
              type="password"
              required={ownerFormMode === 'create'}
              minLength={12}
              autoComplete="new-password"
              value={ownerPassword}
              onChange={(event) => setOwnerPassword(event.target.value)}
            />
          </div>
          <p className="text-xs text-neutral-500">
            Semua data pemilik, akses login, dan penugasan cabang dikelola dari master data ini.
          </p>
          <div className="flex justify-end gap-3 border-t border-neutral-200 pt-4 dark:border-neutral-800">
            <Button type="button" variant="secondary" onClick={() => setOwnerFormMode(null)} disabled={ownerSubmitting}>Batal</Button>
            <Button type="submit" variant="primary" disabled={ownerSubmitting}>
              {ownerSubmitting ? 'Menyimpan...' : 'Simpan Data Pemilik'}
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
