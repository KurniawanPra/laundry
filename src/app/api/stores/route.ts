import { NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';
import { ApiError, errorResponse, parseJsonBody, requireApiUser, requireTenantApiUser } from '@/lib/api-utils';
import { prisma } from '@/lib/prisma';
import { storeInputSchema } from '@/lib/laundry-validation';

export async function GET() {
  const auth = await requireTenantApiUser(undefined, { allowGlobalSuperOwner: true });
  if (auth.response) return auth.response;

  try {
    const isSuperOwner = auth.user.role === 'SUPER_OWNER';

    const whereClause: Prisma.StoreWhereInput = {};
    if (!isSuperOwner) {
      const allowedStoreIds = auth.user.stores.map((s) => s.id);
      whereClause.id = { in: allowedStoreIds };
    }

    const stores = await prisma.store.findMany({
      where: whereClause,
      include: {
        tenant: { select: { id: true, name: true, slug: true, status: true } },
        owner: {
          select: { id: true, tenantId: true, name: true, email: true, isActive: true },
        },
        _count: {
          select: {
            orders: true,
            customers: true,
            services: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    // Untuk SUPER_OWNER, tambahkan ringkasan performa finansial per toko
    if (isSuperOwner) {
      const storeSummaries = await Promise.all(
        stores.map(async (store) => {
          const payments = await prisma.payment.aggregate({
            where: { order: { storeId: store.id } },
            _sum: { amount: true },
          });

          const activeOrders = await prisma.order.count({
            where: {
              storeId: store.id,
              status: { notIn: ['COMPLETED', 'CANCELLED'] },
            },
          });

          return {
            id: store.id,
            tenantId: store.tenantId,
            tenant: store.tenant,
            code: store.code,
            name: store.name,
            address: store.address,
            phone: store.phone,
            isActive: store.isActive,
            owner: store.owner,
            stats: {
              totalOrders: store._count.orders,
              activeOrders,
              totalCustomers: store._count.customers,
              totalServices: store._count.services,
              totalRevenue: payments._sum.amount ?? 0,
            },
            createdAt: store.createdAt,
          };
        }),
      );

      return NextResponse.json(storeSummaries);
    }

    return NextResponse.json(stores);
  } catch (error) {
    return errorResponse(error, 'Gagal memuat daftar toko.');
  }
}

export async function POST(request: Request) {
  const auth = await requireApiUser(['SUPER_OWNER']);
  if (auth.response) return auth.response;

  const parsed = await parseJsonBody(request, storeInputSchema);
  if (parsed.response) return parsed.response;

  const { tenantId, name, code, address, phone, ownerId, isActive } = parsed.data;

  try {
    const tenant = await prisma.tenant.findUnique({ where: { id: tenantId }, select: { id: true } });
    if (!tenant) throw new ApiError('Tenant SaaS tidak ditemukan.', 404);

    const ownerUser = ownerId
      ? await prisma.user.findUnique({ where: { id: ownerId } })
      : null;
    if (ownerId && (
      !ownerUser ||
      ownerUser.role !== 'OWNER' ||
      ownerUser.tenantId !== tenantId ||
      !ownerUser.isActive
    )) {
      throw new ApiError('Pilih akun Owner aktif dari tenant yang dipilih.', 400);
    }

    // Pastikan kode toko unik dalam tenant
    const existing = await prisma.store.findFirst({
      where: { tenantId, code: code.toUpperCase() },
    });
    if (existing) {
      throw new ApiError('Kode toko sudah digunakan. Pilih kode lain.', 409);
    }

    const newStore = await prisma.$transaction(async (transaction) => {
      if (ownerId) {
        const ownerAssignedStore = await transaction.store.findFirst({
          where: { ownerId },
          select: { id: true },
        });
        const ownerMembership = await transaction.storeUser.findFirst({
          where: { userId: ownerId, role: 'OWNER' },
          select: { storeId: true },
        });
        if (ownerAssignedStore || ownerMembership) {
          throw new ApiError('Satu akun Owner hanya dapat ditugaskan ke satu cabang.', 409);
        }
      }

      const store = await transaction.store.create({
        data: {
          tenantId,
          name,
          code: code.toUpperCase(),
          address: address || null,
          phone: phone || null,
          ownerId: ownerId || null,
          isActive: isActive ?? true,
        },
        include: {
          tenant: { select: { id: true, name: true, slug: true, status: true } },
          owner: { select: { id: true, tenantId: true, name: true, email: true, isActive: true } },
        },
      });

      const templateServices = await transaction.service.findMany({
        where: { tenantId, storeId: { not: null } },
        take: 7,
        include: { stages: true },
      });

      for (const template of templateServices) {
        const createdService = await transaction.service.create({
          data: {
            tenantId,
            name: template.name,
            unit: template.unit,
            unitCode: template.unitCode,
            price: template.price,
            regularPrice: template.regularPrice,
            expressPrice: template.expressPrice,
            durationHrs: template.durationHrs,
            expressDurationHrs: template.expressDurationHrs,
            isActive: template.isActive,
            storeId: store.id,
          },
        });
        if (template.stages.length > 0) {
          await transaction.serviceWorkflowStage.createMany({
            data: template.stages.map((stage) => ({
              serviceId: createdService.id,
              stage: stage.stage,
              position: stage.position,
            })),
          });
        }
      }

      if (ownerId) {
        await transaction.storeUser.upsert({
          where: { userId_storeId: { userId: ownerId, storeId: store.id } },
          update: { role: 'OWNER' },
          create: { userId: ownerId, storeId: store.id, role: 'OWNER' },
        });
      }
      return store;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });

    return NextResponse.json(newStore, { status: 201 });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      const target = error.meta?.target;
      const targetName = Array.isArray(target) ? target.join(',') : String(target ?? '');
      if (targetName.includes('ownerId')) {
        return errorResponse(new ApiError('Satu akun Owner hanya dapat ditugaskan ke satu cabang.', 409), '');
      }
      return errorResponse(new ApiError('Kode toko sudah terdaftar.', 409), '');
    }
    return errorResponse(error, 'Gagal menambahkan toko baru.');
  }
}
