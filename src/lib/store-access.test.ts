import assert from 'node:assert/strict';
import test from 'node:test';
import {
  canAccessStore,
  getAccessibleStoreIds,
  getStoreAssignmentFilter,
  resolveActiveStoreId,
  resolveTenantContext,
} from './store-access';
import { hasPermission } from './rbac';
import type { CurrentUser } from './auth';

const tenantUser: CurrentUser = {
  id: 1,
  name: 'Owner',
  email: 'owner@example.test',
  role: 'OWNER',
  isActive: true,
  tenantId: 10,
  tenant: null,
  customPermissions: [],
  activeStoreId: 21,
  activeStore: null,
  stores: [
    { id: 21, code: 'A', name: 'Outlet A' },
    { id: 22, code: 'B', name: 'Outlet B' },
  ],
};

test('outlet terpilih membatasi akses order pada tenant user', () => {
  assert.deepEqual(getAccessibleStoreIds(tenantUser), [21]);
  assert.equal(canAccessStore(tenantUser, 21), true);
  assert.equal(canAccessStore(tenantUser, 22), false);
  assert.equal(canAccessStore(tenantUser, 99), false);
});

test('Super Owner global hanya mendapat semua outlet pada mode semua outlet', () => {
  const globalUser: CurrentUser = {
    ...tenantUser,
    role: 'SUPER_OWNER',
    tenantId: null,
    activeStoreId: null,
  };
  assert.equal(getAccessibleStoreIds(globalUser), null);
  assert.equal(canAccessStore(globalUser, 99), true);

  const selectedStoreUser = { ...globalUser, activeStoreId: 21 };
  assert.deepEqual(getAccessibleStoreIds(selectedStoreUser), [21]);
  assert.equal(canAccessStore(selectedStoreUser, 22), false);
});

test('outlet aktif yang tidak ada dalam daftar akses ditolak', () => {
  const invalidSelection = { ...tenantUser, activeStoreId: 99 };
  assert.deepEqual(getAccessibleStoreIds(invalidSelection), []);
  assert.equal(canAccessStore(invalidSelection, 99), false);
});

test('pilihan semua outlet global tidak tertimpa oleh outlet default', () => {
  assert.equal(resolveActiveStoreId({
    role: 'SUPER_OWNER',
    tenantId: null,
    stores: tenantUser.stores,
  }, 'all'), null);
  assert.equal(resolveActiveStoreId({
    role: 'OWNER',
    tenantId: 10,
    stores: tenantUser.stores,
  }, 'all'), tenantUser.stores[0].id);
});

test('outlet pilihan Super Owner global menetapkan tenant untuk konteks API', () => {
  const globalUser: CurrentUser = {
    ...tenantUser,
    role: 'SUPER_OWNER',
    tenantId: null,
    tenant: null,
  };
  const selectedTenant = {
    id: 10,
    name: 'Laundry Utama',
    slug: 'laundry-utama',
    status: 'ACTIVE' as const,
  };

  assert.deepEqual(resolveTenantContext(globalUser, 21, selectedTenant), {
    tenantId: 10,
    tenant: selectedTenant,
  });
  assert.deepEqual(resolveTenantContext(globalUser, null, selectedTenant), {
    tenantId: null,
    tenant: null,
  });
});

test('filter toko membatasi staf ke membership dan Owner ke cabang miliknya', () => {
  assert.deepEqual(getStoreAssignmentFilter({ id: 8, role: 'PETUGAS' }), {
    users: { some: { userId: 8 } },
  });
  assert.deepEqual(getStoreAssignmentFilter({ id: 9, role: 'OWNER' }), {
    ownerId: 9,
  });
  assert.deepEqual(getStoreAssignmentFilter({ id: 1, role: 'SUPER_OWNER' }), {});
});

test('pembayaran awal order harus memiliki izin payment.receive', async () => {
  const washer = { ...tenantUser, role: 'WASHER' as const };
  const petugas = { ...tenantUser, role: 'PETUGAS' as const };

  assert.equal((await hasPermission(washer, 'payment.receive')).allowed, false);
  assert.equal((await hasPermission(petugas, 'payment.receive')).allowed, true);
});
