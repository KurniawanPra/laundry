import assert from 'node:assert/strict';
import test from 'node:test';
import { staffInputSchema, staffUpdateSchema } from './laundry-validation';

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
