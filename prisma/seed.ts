import { PrismaClient } from '@prisma/client';
import { hashPassword } from '../src/lib/password';

const prisma = new PrismaClient();

async function main() {
  const superOwnerEmail = process.env.SUPER_OWNER_EMAIL?.trim().toLowerCase();
  const ownerEmail = process.env.OWNER_EMAIL?.trim().toLowerCase();
  const owner2Email = process.env.OWNER2_EMAIL?.trim().toLowerCase();
  const superOwnerPassword = process.env.SUPER_OWNER_PASSWORD;
  const ownerPassword = process.env.OWNER_PASSWORD;
  const owner2Password = process.env.OWNER2_PASSWORD;

  if (!superOwnerEmail || !ownerEmail || !owner2Email || !superOwnerPassword || !ownerPassword || !owner2Password) {
    throw new Error('Kredensial Super Owner dan kedua Owner wajib dikonfigurasi di environment.');
  }
  const validEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  const accountEmails = [superOwnerEmail, ownerEmail, owner2Email];
  if (accountEmails.some((email) => !validEmail.test(email)) || new Set(accountEmails).size !== accountEmails.length) {
    throw new Error('Email Super Owner dan kedua Owner harus valid dan berbeda.');
  }
  const secondTenantSlug = process.env.TENANT2_SLUG?.trim() || 'laundry-kedua';
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(secondTenantSlug) || secondTenantSlug === 'laundry-utama') {
    throw new Error('TENANT2_SLUG harus valid dan berbeda dari laundry-utama.');
  }
  if ([superOwnerPassword, ownerPassword, owner2Password].some((password) => password.length < 12)) {
    throw new Error('Kata sandi Super Owner dan kedua Owner minimal 12 karakter.');
  }

  // 0. Seed Default Tenant
  const defaultTenant = await prisma.tenant.upsert({
    where: { slug: 'laundry-utama' },
    update: {},
    create: {
      name: 'Laundry Utama',
      slug: 'laundry-utama',
      status: 'ACTIVE',
    },
  });

  // 1. Seed Toko / Cabang Awal
  const mainStore = await prisma.store.upsert({
    where: { tenantId_code: { tenantId: defaultTenant.id, code: 'PST' } },
    update: {},
    create: {
      tenantId: defaultTenant.id,
      code: 'PST',
      name: 'Laundry Cabang Pusat',
      address: 'Jl. Jenderal Sudirman No. 1, Jakarta Pusat',
      phone: '081211112222',
      isActive: true,
    },
  });

  const secondTenant = await prisma.tenant.upsert({
    where: { slug: secondTenantSlug },
    update: {},
    create: {
      name: process.env.TENANT2_NAME?.trim() || 'Laundry Kedua',
      slug: secondTenantSlug,
      status: 'ACTIVE',
    },
  });

  const secondStore = await prisma.store.upsert({
    where: { tenantId_code: { tenantId: secondTenant.id, code: 'PST' } },
    update: {},
    create: {
      tenantId: secondTenant.id,
      code: 'PST',
      name: process.env.TENANT2_STORE_NAME?.trim() || 'Laundry Kedua - Pusat',
      isActive: true,
    },
  });

  console.log(`Toko SaaS terdaftar: ${mainStore.name} (${defaultTenant.slug}) & ${secondStore.name} (${secondTenant.slug})`);

  // 2. Hubungkan data eksisting tanpa toko ke Toko Pusat
  await prisma.service.updateMany({
    where: { storeId: null },
    data: { storeId: mainStore.id },
  });
  await prisma.laundrySpeed.updateMany({
    where: { storeId: null },
    data: { storeId: mainStore.id },
  });
  await prisma.customer.updateMany({
    where: { storeId: null },
    data: { storeId: mainStore.id },
  });
  await prisma.order.updateMany({
    where: { storeId: null },
    data: { storeId: mainStore.id },
  });
  await prisma.cashClosure.updateMany({
    where: { storeId: null },
    data: { storeId: mainStore.id },
  });

  // 3. Seed Layanan Bawaan untuk Toko Pusat
  const services = [
    {
      name: 'Cuci Komplit Reguler',
      unit: 'kg',
      unitCode: 'PER_KG' as const,
      regularPrice: 7000,
      expressPrice: 10000,
      durationHrs: 48,
      expressDurationHrs: 24,
      stages: ['WASHING', 'DRYING', 'IRONING'] as const,
    },
    {
      name: 'Cuci Komplit Kilat (1 Hari)',
      unit: 'kg',
      unitCode: 'PER_KG' as const,
      regularPrice: 12000,
      expressPrice: 15000,
      durationHrs: 24,
      expressDurationHrs: 12,
      stages: ['WASHING', 'DRYING', 'IRONING'] as const,
    },
    {
      name: 'Cuci Kering Lipat',
      unit: 'kg',
      unitCode: 'PER_KG' as const,
      regularPrice: 5000,
      expressPrice: 7500,
      durationHrs: 24,
      expressDurationHrs: 12,
      stages: ['WASHING', 'DRYING'] as const,
    },
    {
      name: 'Setrika Saja',
      unit: 'kg',
      unitCode: 'PER_KG' as const,
      regularPrice: 5000,
      expressPrice: 7500,
      durationHrs: 24,
      expressDurationHrs: 12,
      stages: ['IRONING'] as const,
    },
    {
      name: 'Bed Cover Besar',
      unit: 'pcs',
      unitCode: 'PER_PCS' as const,
      regularPrice: 25000,
      expressPrice: 37500,
      durationHrs: 72,
      expressDurationHrs: 36,
      stages: ['WASHING', 'DRYING', 'IRONING'] as const,
    },
    {
      name: 'Selimut / Sprei Set',
      unit: 'pcs',
      unitCode: 'PER_PCS' as const,
      regularPrice: 15000,
      expressPrice: 22500,
      durationHrs: 48,
      expressDurationHrs: 24,
      stages: ['WASHING', 'DRYING', 'IRONING'] as const,
    },
    {
      name: 'Karpet',
      unit: 'm²',
      unitCode: 'PER_M2' as const,
      regularPrice: 20000,
      expressPrice: 30000,
      durationHrs: 72,
      expressDurationHrs: 36,
      stages: ['WASHING', 'DRYING'] as const,
    },
  ];

  for (const { tenantId, storeId } of [
    { tenantId: defaultTenant.id, storeId: mainStore.id },
    { tenantId: secondTenant.id, storeId: secondStore.id },
  ]) {
    for (const service of services) {
      const existing = await prisma.service.findFirst({
        where: { name: service.name, storeId },
      });
      if (existing) continue;

      const data = {
        tenantId,
        name: service.name,
        unit: service.unit,
        unitCode: service.unitCode,
        price: service.regularPrice,
        regularPrice: service.regularPrice,
        expressPrice: service.expressPrice,
        durationHrs: service.durationHrs,
        expressDurationHrs: service.expressDurationHrs,
        storeId,
      };
      const savedService = await prisma.service.create({ data });

      await prisma.serviceWorkflowStage.createMany({
        data: service.stages.map((stage, index) => ({
          serviceId: savedService.id,
          stage,
          position: index + 1,
        })),
      });
    }
  }

  for (const speed of [
    { name: 'Reguler', priceMultiplier: 1, durationMultiplier: 1, storeId: mainStore.id },
    { name: 'Express', priceMultiplier: 1.5, durationMultiplier: 0.5, storeId: mainStore.id },
  ]) {
    await prisma.laundrySpeed.upsert({
      where: { tenantId_name: { tenantId: defaultTenant.id, name: speed.name } },
      update: { storeId: mainStore.id, tenantId: defaultTenant.id },
      create: { ...speed, tenantId: defaultTenant.id },
    });
  }

  await prisma.appSetting.upsert({
    where: { tenantId_key: { tenantId: defaultTenant.id, key: 'uncollectedReadyDays' } },
    update: {},
    create: { tenantId: defaultTenant.id, key: 'uncollectedReadyDays', value: '7' },
  });
  await prisma.appSetting.upsert({
    where: { tenantId_key: { tenantId: secondTenant.id, key: 'uncollectedReadyDays' } },
    update: {},
    create: { tenantId: secondTenant.id, key: 'uncollectedReadyDays', value: '7' },
  });

  for (const speed of [
    { name: 'Reguler', priceMultiplier: 1, durationMultiplier: 1 },
    { name: 'Express', priceMultiplier: 1.5, durationMultiplier: 0.5 },
  ]) {
    await prisma.laundrySpeed.upsert({
      where: { tenantId_name: { tenantId: secondTenant.id, name: speed.name } },
      update: {},
      create: { ...speed, tenantId: secondTenant.id, storeId: secondStore.id },
    });
  }

  // 4. Seed Akun SUPER_OWNER (Admin Global Multi-Toko)
  const existingSuperOwner = await prisma.user.findUnique({ where: { email: superOwnerEmail } });

  if (existingSuperOwner) {
    if (existingSuperOwner.role !== 'SUPER_OWNER' || existingSuperOwner.tenantId !== null) {
      throw new Error('SUPER_OWNER_EMAIL sudah digunakan akun dengan peran atau tenant berbeda.');
    }
    console.log(`Akun SUPER_OWNER (${superOwnerEmail}) sudah ada; data akun tidak diubah.`);
  } else {
    await prisma.user.create({
      data: {
        name: 'Super Owner (Direksi / Multi-Toko)',
        email: superOwnerEmail,
        passwordHash: await hashPassword(superOwnerPassword),
        role: 'SUPER_OWNER',
      },
    });
    console.log(`Akun SUPER_OWNER (${superOwnerEmail}) berhasil dibuat.`);
  }

  // 5. Seed Akun OWNER (Cabang Pusat)
  const existingOwner = await prisma.user.findUnique({ where: { email: ownerEmail } });

  let ownerUser;
  if (existingOwner) {
    if (existingOwner.role !== 'OWNER' || existingOwner.tenantId !== defaultTenant.id) {
      throw new Error('OWNER_EMAIL sudah digunakan akun dengan peran atau tenant berbeda.');
    }
    ownerUser = existingOwner;
    console.log(`Akun OWNER (${ownerEmail}) sudah ada; data akun tidak diubah.`);
  } else {
    ownerUser = await prisma.user.create({
      data: {
        name: process.env.OWNER_NAME?.trim() || 'Pemilik Cabang Pusat',
        email: ownerEmail,
        tenantId: defaultTenant.id,
        passwordHash: await hashPassword(ownerPassword),
        role: 'OWNER',
      },
    });
    console.log(`Akun OWNER (${ownerEmail}) berhasil dibuat.`);
  }

  if (mainStore.ownerId === null) {
    await prisma.store.update({
      where: { id: mainStore.id },
      data: { ownerId: ownerUser.id },
    });
  }
  if (mainStore.ownerId === null || mainStore.ownerId === ownerUser.id) {
    await prisma.storeUser.upsert({
      where: { userId_storeId: { userId: ownerUser.id, storeId: mainStore.id } },
      update: { role: 'OWNER' },
      create: { userId: ownerUser.id, storeId: mainStore.id, role: 'OWNER' },
    });
  } else {
    console.warn('Pemilik Cabang Pusat sudah ditetapkan; relasi akun tidak diubah oleh seed.');
  }

  const existingOwner2 = await prisma.user.findUnique({ where: { email: owner2Email } });
  let owner2User;
  if (existingOwner2) {
    if (existingOwner2.role !== 'OWNER' || existingOwner2.tenantId !== secondTenant.id) {
      throw new Error('OWNER2_EMAIL sudah digunakan akun dengan peran atau tenant berbeda.');
    }
    owner2User = existingOwner2;
    console.log(`Akun OWNER tenant kedua (${owner2Email}) sudah ada; data akun tidak diubah.`);
  } else {
    owner2User = await prisma.user.create({
      data: {
        name: process.env.OWNER2_NAME?.trim() || 'Pemilik Laundry Kedua',
        email: owner2Email,
        tenantId: secondTenant.id,
        passwordHash: await hashPassword(owner2Password),
        role: 'OWNER',
      },
    });
    console.log(`Akun OWNER tenant kedua (${owner2Email}) berhasil dibuat.`);
  }

  if (secondStore.ownerId === null) {
    await prisma.store.update({
      where: { id: secondStore.id },
      data: { ownerId: owner2User.id },
    });
  }
  if (secondStore.ownerId === null || secondStore.ownerId === owner2User.id) {
    await prisma.storeUser.upsert({
      where: { userId_storeId: { userId: owner2User.id, storeId: secondStore.id } },
      update: { role: 'OWNER' },
      create: { userId: owner2User.id, storeId: secondStore.id, role: 'OWNER' },
    });
  } else {
    console.warn('Pemilik toko tenant kedua sudah ditetapkan; relasi akun tidak diubah oleh seed.');
  }

  console.log('Seed data multi-toko berhasil dijalankan!');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
