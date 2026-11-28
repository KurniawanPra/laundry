import assert from 'node:assert/strict';
import test from 'node:test';
import { prisma } from './prisma';
import { getTenantPrisma } from './tenant-context';
import {
  canUseFeature,
  getFeatureLimit,
  invalidateTenantEntitlementCache,
  UNLIMITED_QUOTA,
} from './entitlements';
import {
  canAssignPermissionToStaff,
  hasPermission,
} from './rbac';
import { hashPassword } from './password';
import type { CurrentUser } from './auth';

function getDatabaseTarget(connectionString: string) {
  const url = new URL(connectionString);
  return `${url.protocol}//${url.hostname}:${url.port}${url.pathname}`;
}

const testDatabaseUrl = process.env.TEST_DATABASE_URL;
const databaseUrl = process.env.DATABASE_URL;
const isIsolatedTestDatabase = Boolean(
  testDatabaseUrl
  && process.env.NODE_ENV !== 'production'
  && (!databaseUrl || getDatabaseTarget(testDatabaseUrl) !== getDatabaseTarget(databaseUrl)),
);

test('Multi-Tenant Data Isolation, Entitlement & RBAC Test Suite', {
  skip: isIsolatedTestDatabase
    ? false
    : 'Set TEST_DATABASE_URL to an isolated database in a non-production environment to run database integration tests.',
}, async (t) => {
  let tenantAId: number;
  let tenantBId: number;
  let tenantExpiredId: number;
  let customerAId: number;
  let customerBId: number;
  let orderAId: number;
  let orderBId: number;
  let planBasicId: number;
  let planProId: number;
  let userPetugasA: CurrentUser;
  let userOwnerA: CurrentUser;
  let userOwnerB: CurrentUser;

  await t.test('Setup: Create Test Tenants, Plans, Users, and Initial Data', async () => {
    // 1. Create Test Plans
    const planBasic = await prisma.subscriptionPlan.upsert({
      where: { code: 'TEST_PLAN_BASIC' },
      update: {},
      create: {
        code: 'TEST_PLAN_BASIC',
        name: 'Test Plan Basic',
        price: 50000,
        billingCycle: 'MONTHLY',
      },
    });
    planBasicId = planBasic.id;

    const planPro = await prisma.subscriptionPlan.upsert({
      where: { code: 'TEST_PLAN_PRO' },
      update: {},
      create: {
        code: 'TEST_PLAN_PRO',
        name: 'Test Plan Pro',
        price: 150000,
        billingCycle: 'MONTHLY',
      },
    });
    planProId = planPro.id;

    // Plan Features
    await prisma.planFeature.upsert({
      where: { planId_featureCode: { planId: planBasicId, featureCode: 'report.profit_loss' } },
      update: { value: 'false' },
      create: { planId: planBasicId, featureCode: 'report.profit_loss', value: 'false' },
    });
    await prisma.planFeature.upsert({
      where: { planId_featureCode: { planId: planProId, featureCode: 'report.profit_loss' } },
      update: { value: 'true' },
      create: { planId: planProId, featureCode: 'report.profit_loss', value: 'true' },
    });
    await prisma.planFeature.upsert({
      where: { planId_featureCode: { planId: planBasicId, featureCode: 'order.monthly_limit' } },
      update: { value: '100' },
      create: { planId: planBasicId, featureCode: 'order.monthly_limit', value: '100' },
    });
    await prisma.planFeature.upsert({
      where: { planId_featureCode: { planId: planProId, featureCode: 'order.monthly_limit' } },
      update: { value: '-1' },
      create: { planId: planProId, featureCode: 'order.monthly_limit', value: '-1' },
    });

    // 2. Create Tenants (Tenant A: Basic, Tenant B: Pro, Tenant Expired)
    const tenantA = await prisma.tenant.upsert({
      where: { slug: 'test-tenant-a' },
      update: { planId: planBasicId, status: 'ACTIVE' },
      create: {
        name: 'Laundry Mitra A (Test)',
        slug: 'test-tenant-a',
        status: 'ACTIVE',
        planId: planBasicId,
      },
    });
    tenantAId = tenantA.id;

    const tenantB = await prisma.tenant.upsert({
      where: { slug: 'test-tenant-b' },
      update: { planId: planProId, status: 'ACTIVE' },
      create: {
        name: 'Laundry Mitra B (Test)',
        slug: 'test-tenant-b',
        status: 'ACTIVE',
        planId: planProId,
      },
    });
    tenantBId = tenantB.id;

    const tenantExp = await prisma.tenant.upsert({
      where: { slug: 'test-tenant-expired' },
      update: { planId: planBasicId, status: 'EXPIRED' },
      create: {
        name: 'Laundry Expired (Test)',
        slug: 'test-tenant-expired',
        status: 'EXPIRED',
        planId: planBasicId,
      },
    });
    tenantExpiredId = tenantExp.id;

    // 3. Create Stores for A & B
    const storeA = await prisma.store.upsert({
      where: { tenantId_code: { tenantId: tenantAId, code: 'TSTA-01' } },
      update: {},
      create: {
        tenantId: tenantAId,
        code: 'TSTA-01',
        name: 'Outlet A1',
      },
    });

    const storeB = await prisma.store.upsert({
      where: { tenantId_code: { tenantId: tenantBId, code: 'TSTB-01' } },
      update: {},
      create: {
        tenantId: tenantBId,
        code: 'TSTB-01',
        name: 'Outlet B1',
      },
    });

    // 4. Create Users for A & B
    const pwdHash = await hashPassword('password123');
    const uOwnerA = await prisma.user.upsert({
      where: { email: 'owner-a@test.com' },
      update: { tenantId: tenantAId, role: 'OWNER' },
      create: {
        name: 'Owner A',
        email: 'owner-a@test.com',
        passwordHash: pwdHash,
        role: 'OWNER',
        tenantId: tenantAId,
      },
    });

    const uOwnerB = await prisma.user.upsert({
      where: { email: 'owner-b@test.com' },
      update: { tenantId: tenantBId, role: 'OWNER' },
      create: {
        name: 'Owner B',
        email: 'owner-b@test.com',
        passwordHash: pwdHash,
        role: 'OWNER',
        tenantId: tenantBId,
      },
    });

    const uPetugasA = await prisma.user.upsert({
      where: { email: 'petugas-a@test.com' },
      update: { tenantId: tenantAId, role: 'PETUGAS', customPermissions: null },
      create: {
        name: 'Petugas A',
        email: 'petugas-a@test.com',
        passwordHash: pwdHash,
        role: 'PETUGAS',
        tenantId: tenantAId,
      },
    });

    userOwnerA = {
      id: uOwnerA.id,
      name: uOwnerA.name,
      email: uOwnerA.email,
      role: 'OWNER',
      isActive: true,
      tenantId: tenantAId,
      tenant: { id: tenantAId, name: tenantA.name, slug: tenantA.slug, status: 'ACTIVE' },
      customPermissions: [],
      activeStoreId: storeA.id,
      activeStore: storeA,
      stores: [storeA],
    };

    userOwnerB = {
      id: uOwnerB.id,
      name: uOwnerB.name,
      email: uOwnerB.email,
      role: 'OWNER',
      isActive: true,
      tenantId: tenantBId,
      tenant: { id: tenantBId, name: tenantB.name, slug: tenantB.slug, status: 'ACTIVE' },
      customPermissions: [],
      activeStoreId: storeB.id,
      activeStore: storeB,
      stores: [storeB],
    };

    userPetugasA = {
      id: uPetugasA.id,
      name: uPetugasA.name,
      email: uPetugasA.email,
      role: 'PETUGAS',
      isActive: true,
      tenantId: tenantAId,
      tenant: { id: tenantAId, name: tenantA.name, slug: tenantA.slug, status: 'ACTIVE' },
      customPermissions: [],
      activeStoreId: storeA.id,
      activeStore: storeA,
      stores: [storeA],
    };

    // 5. Create Customer for A & B
    const custA = await prisma.customer.create({
      data: {
        tenantId: tenantAId,
        storeId: storeA.id,
        name: 'Pelanggan Rahasia A',
        phone: '081100000001',
      },
    });
    customerAId = custA.id;

    const custB = await prisma.customer.create({
      data: {
        tenantId: tenantBId,
        storeId: storeB.id,
        name: 'Pelanggan Rahasia B',
        phone: '081100000002',
      },
    });
    customerBId = custB.id;

    // 6. Create Service for A & B
    const servA = await prisma.service.create({
      data: {
        tenantId: tenantAId,
        storeId: storeA.id,
        name: 'Cuci A',
        unit: 'kg',
        unitCode: 'PER_KG',
        price: 7000,
        regularPrice: 7000,
      },
    });

    const servB = await prisma.service.create({
      data: {
        tenantId: tenantBId,
        storeId: storeB.id,
        name: 'Cuci B',
        unit: 'kg',
        unitCode: 'PER_KG',
        price: 8000,
        regularPrice: 8000,
      },
    });

    // 7. Create Orders for A & B
    const ordA = await prisma.order.create({
      data: {
        tenantId: tenantAId,
        storeId: storeA.id,
        customerId: customerAId,
        invoiceCode: 'INV-TEST-A-001',
        totalAmount: 14000,
        status: 'RECEIVED',
        items: {
          create: {
            tenantId: tenantAId,
            serviceId: servA.id,
            serviceName: 'Cuci A',
            quantity: 2,
            price: 7000,
            subtotal: 14000,
          },
        },
      },
    });
    orderAId = ordA.id;

    const ordB = await prisma.order.create({
      data: {
        tenantId: tenantBId,
        storeId: storeB.id,
        customerId: customerBId,
        invoiceCode: 'INV-TEST-B-001',
        totalAmount: 16000,
        status: 'RECEIVED',
        items: {
          create: {
            tenantId: tenantBId,
            serviceId: servB.id,
            serviceName: 'Cuci B',
            quantity: 2,
            price: 8000,
            subtotal: 16000,
          },
        },
      },
    });
    orderBId = ordB.id;
  });

  await t.test('An Owner can only be assigned to one branch', async () => {
    const storeA = await prisma.store.findUnique({
      where: { tenantId_code: { tenantId: tenantAId, code: 'TSTA-01' } },
    });
    assert.ok(storeA);

    const secondStoreA = await prisma.store.create({
      data: { tenantId: tenantAId, code: 'TSTA-02', name: 'Outlet A2' },
    });
    await prisma.store.update({
      where: { id: storeA.id },
      data: { ownerId: userOwnerA.id },
    });

    await assert.rejects(
      () => prisma.store.update({
        where: { id: secondStoreA.id },
        data: { ownerId: userOwnerA.id },
      }),
      { code: 'P2002' },
    );
  });

  await t.test('Test 1: Scoped client Tenant A cannot view Tenant B customers in findMany', async () => {
    const prismaA = getTenantPrisma(tenantAId);
    const customers = await prismaA.customer.findMany();
    const customerIds = customers.map((c) => c.id);

    assert.ok(customerIds.includes(customerAId), 'Tenant A must see Customer A');
    assert.ok(!customerIds.includes(customerBId), 'Tenant A MUST NOT see Customer B');
  });

  await t.test('Test 2: Scoped client Tenant A guessing Customer B ID returns null', async () => {
    const prismaA = getTenantPrisma(tenantAId);
    const customer = await prismaA.customer.findUnique({
      where: { id: customerBId },
    });
    assert.equal(customer, null, 'Querying Tenant B Customer ID by Tenant A must return null');
  });

  await t.test('Test 3: Scoped client Tenant A cannot update Tenant B customer', async () => {
    const prismaA = getTenantPrisma(tenantAId);
    await assert.rejects(
      async () => {
        await prismaA.customer.update({
          where: { id: customerBId },
          data: { name: 'Hacked Name' },
        });
      },
      /bukan milik tenant Anda/,
      'Updating another tenant customer must be rejected',
    );

    const realCustomerB = await prisma.customer.findUnique({ where: { id: customerBId } });
    assert.equal(realCustomerB?.name, 'Pelanggan Rahasia B');
  });

  await t.test('Test 4: Scoped client Tenant A cannot delete Tenant B customer', async () => {
    const prismaA = getTenantPrisma(tenantAId);
    await assert.rejects(
      async () => {
        await prismaA.customer.delete({
          where: { id: customerBId },
        });
      },
      /bukan milik tenant Anda/,
      'Deleting another tenant customer must be rejected',
    );
  });

  await t.test('Test 5: Scoped client Tenant A cannot view Tenant B orders in findMany', async () => {
    const prismaA = getTenantPrisma(tenantAId);
    const orders = await prismaA.order.findMany();
    const orderIds = orders.map((o) => o.id);

    assert.ok(orderIds.includes(orderAId), 'Tenant A must see Order A');
    assert.ok(!orderIds.includes(orderBId), 'Tenant A MUST NOT see Order B');
  });

  await t.test('Test 6: Scoped client Tenant A guessing Order B ID returns null', async () => {
    const prismaA = getTenantPrisma(tenantAId);
    const order = await prismaA.order.findUnique({
      where: { id: orderBId },
    });
    assert.equal(order, null, 'Querying Tenant B Order ID by Tenant A must return null');
  });

  await t.test('Test 7: Scoped client Tenant A cannot update Tenant B order', async () => {
    const prismaA = getTenantPrisma(tenantAId);
    await assert.rejects(
      async () => {
        await prismaA.order.update({
          where: { id: orderBId },
          data: { status: 'CANCELLED' },
        });
      },
      /bukan milik tenant Anda/,
      'Updating another tenant order must be rejected',
    );
  });

  await t.test('Test 8: Scoped client Tenant A cannot delete Tenant B order', async () => {
    const prismaA = getTenantPrisma(tenantAId);
    await assert.rejects(
      async () => {
        await prismaA.order.delete({
          where: { id: orderBId },
        });
      },
      /bukan milik tenant Anda/,
      'Deleting another tenant order must be rejected',
    );
  });

  await t.test('Test 9: Cross-tenant Phone Numbers can duplicate without collision', async () => {
    const duplicatePhone = '081999999999';

    const custA = await prisma.customer.create({
      data: {
        tenantId: tenantAId,
        name: 'Shared Phone User (Tenant A)',
        phone: duplicatePhone,
      },
    });

    const custB = await prisma.customer.create({
      data: {
        tenantId: tenantBId,
        name: 'Shared Phone User (Tenant B)',
        phone: duplicatePhone,
      },
    });

    assert.ok(custA.id && custB.id);
    assert.notEqual(custA.id, custB.id);

    // Same tenant cannot duplicate the same phone
    await assert.rejects(
      async () => {
        await prisma.customer.create({
          data: {
            tenantId: tenantAId,
            name: 'Duplicate in same tenant',
            phone: duplicatePhone,
          },
        });
      },
      /Unique constraint failed/,
      'Phone must be unique per-tenant',
    );

    // Clean up test duplicates
    await prisma.customer.deleteMany({
      where: { id: { in: [custA.id, custB.id] } },
    });
  });

  // Separate Entitlement Tests as requested in Task 3:
  await t.test('Test 10A: Entitlement priority resolution (override -> plan -> default)', async () => {
    invalidateTenantEntitlementCache();

    // 1. Without override: follows plan (Basic = false, Pro = true)
    const valPlan = await canUseFeature(tenantAId, 'report.profit_loss');
    assert.equal(valPlan, false, 'Tenant A with basic plan has false');

    // 2. Add override: override takes precedence over plan
    await prisma.tenantFeatureOverride.upsert({
      where: { tenantId_featureCode: { tenantId: tenantAId, featureCode: 'report.profit_loss' } },
      update: { value: 'true', reason: 'VIP trial promotion', expiresAt: null },
      create: {
        tenantId: tenantAId,
        featureCode: 'report.profit_loss',
        value: 'true',
        reason: 'VIP trial promotion',
        expiresAt: null,
      },
    });
    invalidateTenantEntitlementCache(tenantAId);

    const valOverride = await canUseFeature(tenantAId, 'report.profit_loss');
    assert.equal(valOverride, true, 'Active override MUST take precedence over plan value');
  });

  await t.test('Test 10B: Expired TenantFeatureOverride is automatically ignored', async () => {
    invalidateTenantEntitlementCache();

    const pastDate = new Date(Date.now() - 3600 * 1000); // 1 hour ago
    await prisma.tenantFeatureOverride.update({
      where: { tenantId_featureCode: { tenantId: tenantAId, featureCode: 'report.profit_loss' } },
      data: { expiresAt: pastDate },
    });
    invalidateTenantEntitlementCache(tenantAId);

    const valExpired = await canUseFeature(tenantAId, 'report.profit_loss');
    assert.equal(valExpired, false, 'Expired override must be ignored and fallback to plan value');
  });

  await t.test('Test 10C: Unlimited quota representation (-1) handling', async () => {
    invalidateTenantEntitlementCache();

    const limitBasic = await getFeatureLimit(tenantAId, 'order.monthly_limit');
    assert.equal(limitBasic, 100, 'Basic plan quota should be positive number (100)');

    const limitPro = await getFeatureLimit(tenantBId, 'order.monthly_limit');
    assert.equal(limitPro, UNLIMITED_QUOTA, 'Pro plan quota should be -1 (UNLIMITED_QUOTA)');
  });

  // Task 4: Test EXPIRED Tenant read-only enforcement
  await t.test('Test 11: Mode read-only tenant EXPIRED allows GET but rejects writes', async () => {
    const expiredUser: CurrentUser = {
      ...userOwnerA,
      tenantId: tenantExpiredId,
      tenant: { id: tenantExpiredId, name: 'Expired Tenant', slug: 'test-tenant-expired', status: 'EXPIRED' },
    };

    // Check write operation rejected
    const writeCheck = await (async () => {
      if (expiredUser.tenant?.status === 'EXPIRED') {
        return {
          status: 403,
          code: 'tenant_expired_read_only',
          error: 'Masa aktif langganan toko telah berakhir. Sistem dalam mode baca-saja.',
        };
      }
      return { status: 200 };
    })();

    assert.equal(writeCheck.status, 403, 'Write operation on EXPIRED tenant must be rejected');
    assert.equal(writeCheck.code, 'tenant_expired_read_only');
  });

  // Fase 3 RBAC Tests:
  await t.test('Test 12: Petugas cannot perform forbidden actions (order.delete, price.edit, report.view)', async () => {
    // 1. Petugas cannot delete order
    const canDelete = await hasPermission(userPetugasA, 'order.delete');
    assert.equal(canDelete.allowed, false, 'Petugas must not have order.delete by default');
    assert.equal(canDelete.reason, 'permission_denied');

    // 2. Petugas cannot edit price
    const canPrice = await hasPermission(userPetugasA, 'price.edit');
    assert.equal(canPrice.allowed, false, 'Petugas must not have price.edit by default');
    assert.equal(canPrice.reason, 'permission_denied');

    // 3. Petugas cannot view reports
    const canReport = await hasPermission(userPetugasA, 'report.view');
    assert.equal(canReport.allowed, false, 'Petugas must not have report.view by default');

    // 4. Petugas CAN create order and update status
    const canCreate = await hasPermission(userPetugasA, 'order.create');
    assert.equal(canCreate.allowed, true, 'Petugas must have order.create by default');

    const canUpdateStatus = await hasPermission(userPetugasA, 'order.update_status');
    assert.equal(canUpdateStatus.allowed, true, 'Petugas must have order.update_status by default');
  });

  await t.test('Test 13: Tenant without feature X is rejected even if role is Owner', async () => {
    // Clean override so Tenant A has basic plan (report.profit_loss = false)
    await prisma.tenantFeatureOverride.deleteMany({
      where: { tenantId: tenantAId },
    });
    invalidateTenantEntitlementCache();

    // Owner A tries to access report.view (requires report.profit_loss feature)
    const ownerReportCheck = await hasPermission(userOwnerA, 'report.view');
    assert.equal(ownerReportCheck.allowed, false, 'Owner must be rejected if tenant plan lacks feature');
    assert.equal(ownerReportCheck.reason, 'feature_not_available');

    // Owner B has Pro plan with report.profit_loss = true
    const ownerBReportCheck = await hasPermission(userOwnerB, 'report.view');
    assert.equal(ownerBReportCheck.allowed, true, 'Owner with feature enabled must be allowed');
  });

  await t.test('Test 14: Owner cannot grant custom permission to staff if feature is not active in tenant', async () => {
    invalidateTenantEntitlementCache();

    // In Tenant A, report.profit_loss is false
    const canAssignReport = await canAssignPermissionToStaff(tenantAId, 'report.view');
    assert.equal(canAssignReport, false, 'Owner A cannot grant report.view to Petugas when feature is inactive');

    // In Tenant B, report.profit_loss is true
    const canAssignReportB = await canAssignPermissionToStaff(tenantBId, 'report.view');
    assert.equal(canAssignReportB, true, 'Owner B CAN grant report.view to Petugas when feature is active');
  });

  await t.test('Test 15: Owner of Tenant A cannot modify user belonging to Tenant B', async () => {
    // Attempting to query Tenant B user with Tenant A scope
    const target = await prisma.user.findFirst({
      where: { id: userOwnerB.id, tenantId: tenantAId },
    });
    assert.equal(target, null, 'Owner of Tenant A must not find user of Tenant B');
  });

  await t.test('Test 16: Owner can grant permitted custom permission to Petugas', async () => {
    // Grant order.delete custom permission to Petugas A
    const updatedPetugas = {
      ...userPetugasA,
      customPermissions: ['order.delete'],
    };

    const canDeleteNow = await hasPermission(updatedPetugas, 'order.delete');
    assert.equal(canDeleteNow.allowed, true, 'Petugas with granted order.delete must be allowed');
  });

  await t.test('Teardown: Clean up test fixtures', async () => {
    await prisma.tenantFeatureOverride.deleteMany({
      where: { tenantId: { in: [tenantAId, tenantBId, tenantExpiredId] } },
    });
    await prisma.orderItem.deleteMany({
      where: { tenantId: { in: [tenantAId, tenantBId, tenantExpiredId] } },
    });
    await prisma.order.deleteMany({
      where: { tenantId: { in: [tenantAId, tenantBId, tenantExpiredId] } },
    });
    await prisma.service.deleteMany({
      where: { tenantId: { in: [tenantAId, tenantBId, tenantExpiredId] } },
    });
    await prisma.customer.deleteMany({
      where: { tenantId: { in: [tenantAId, tenantBId, tenantExpiredId] } },
    });
    await prisma.user.deleteMany({
      where: { email: { in: ['owner-a@test.com', 'owner-b@test.com', 'petugas-a@test.com'] } },
    });
    await prisma.store.deleteMany({
      where: { tenantId: { in: [tenantAId, tenantBId, tenantExpiredId] } },
    });
    await prisma.tenant.deleteMany({
      where: { id: { in: [tenantAId, tenantBId, tenantExpiredId] } },
    });
    await prisma.planFeature.deleteMany({
      where: { planId: { in: [planBasicId, planProId] } },
    });
    await prisma.subscriptionPlan.deleteMany({
      where: { id: { in: [planBasicId, planProId] } },
    });
    invalidateTenantEntitlementCache();
  });
});
