import assert from 'node:assert/strict';
import test from 'node:test';
import {
  staffInputSchema,
  staffUpdateSchema,
  storeInputSchema,
  storeOwnerInputSchema,
  storeOwnerUpdateSchema,
  storeUpdateSchema,
} from './laundry-validation';

const validStaff = {
  name: 'Petugas Laundry',
  email: 'petugas@example.test',
  password: 'secure-password',
  role: 'WASHER',
};

test('form staf hanya menerima peran non-owner dan izin yang dikenal', () => {
  assert.equal(staffInputSchema.safeParse(validStaff).success, true);
  assert.equal(staffInputSchema.safeParse({ ...validStaff, role: 'OWNER' }).success, false);
  assert.equal(staffInputSchema.safeParse({ ...validStaff, role: 'SUPER_OWNER' }).success, false);
  assert.equal(staffInputSchema.safeParse({
    ...validStaff,
    customPermissions: ['unknown.permission'],
  }).success, false);
  assert.equal(staffInputSchema.safeParse({
    ...validStaff,
    customPermissions: ['order.update_status', 'order.update_status'],
  }).success, false);
});

test('perubahan staf tidak dapat menaikkan akun menjadi Owner', () => {
  assert.equal(staffUpdateSchema.safeParse({ role: 'CASHIER' }).success, true);
  assert.equal(staffUpdateSchema.safeParse({ role: 'OWNER' }).success, false);
  assert.equal(staffUpdateSchema.safeParse({ role: 'SUPER_OWNER' }).success, false);
});

test('pembuatan toko wajib memilih tenant dan tenant tidak dapat diganti saat edit', () => {
  const store = { tenantId: 12, name: 'Outlet Baru', code: 'OUTLET-1' };
  assert.equal(storeInputSchema.safeParse(store).success, true);
  assert.equal(storeInputSchema.safeParse({ ...store, tenantId: undefined }).success, false);
  assert.equal(storeUpdateSchema.safeParse({ name: 'Nama Baru' }).success, true);
  assert.equal(storeUpdateSchema.safeParse({ tenantId: 99 }).success, false);
});

test('akun Owner cabang memerlukan kata sandi kuat dan update dapat merotasi kredensial', () => {
  const owner = {
    storeId: 4,
    name: 'Pemilik Outlet',
    email: 'owner@example.test',
    password: 'strong-owner-password',
  };
  assert.equal(storeOwnerInputSchema.safeParse(owner).success, true);
  assert.equal(storeOwnerInputSchema.safeParse({ ...owner, password: 'short' }).success, false);
  assert.equal(storeOwnerUpdateSchema.safeParse({ password: 'new-strong-owner-password' }).success, true);
  assert.equal(storeOwnerUpdateSchema.safeParse({}).success, false);
});
