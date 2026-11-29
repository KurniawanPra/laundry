import { NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';
import { ApiError, errorResponse, parseJsonBody, requireTenantApiUser } from '@/lib/api-utils';
import { getFeatureLimit } from '@/lib/entitlements';
import { prisma } from '@/lib/prisma';
import { hashPassword } from '@/lib/password';
import { canAssignPermissionToStaff } from '@/lib/rbac';
import { canAccessStore, getAccessibleStoreIds } from '@/lib/store-access';
import { staffInputSchema } from '@/lib/laundry-validation';

export async function GET() {
  const auth = await requireTenantApiUser(['OWNER'], { permission: 'staff.manage' });
  if (auth.response) return auth.response;

  const staffWhere: Prisma.UserWhereInput = {};
  if (auth.user.role !== 'SUPER_OWNER' || auth.user.tenantId) {
    staffWhere.tenantId = auth.user.tenantId ?? -1;
  }
  staffWhere.role = { not: 'OWNER' };
  const accessibleStoreIds = getAccessibleStoreIds(auth.user);
  staffWhere.storeMemberships = {
    some: { storeId: { in: accessibleStoreIds ?? [] } },
  };

  const staff = await prisma.user.findMany({
    where: staffWhere,
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      isActive: true,
      customPermissions: true,
      createdAt: true,
      ownedStore: { select: { id: true, name: true, code: true } },
      storeMemberships: {
        select: {
          store: { select: { id: true, name: true, code: true } },
          role: true,
        },
      },
    },
    orderBy: [{ isActive: 'desc' }, { name: 'asc' }],
  });
  return NextResponse.json(staff);
}

export async function POST(request: Request) {
  const auth = await requireTenantApiUser(['OWNER'], {
    isWriteOperation: true,
    permission: 'staff.manage',
  });
  if (auth.response) return auth.response;
  const parsed = await parseJsonBody(request, staffInputSchema);
  if (parsed.response) return parsed.response;

  try {
    const effectiveTenantId = auth.tenantId;
    for (const permission of parsed.data.customPermissions ?? []) {
      if (!(await canAssignPermissionToStaff(effectiveTenantId, permission))) {
        return NextResponse.json(
          {
            error: `Izin '${permission}' tidak dapat diberikan karena fiturnya tidak aktif dalam paket langganan toko Anda.`,
            code: 'feature_not_available',
            permission,
            upgradeRequired: true,
          },
          { status: 403 },
        );
      }
    }

    const staffLimit = await getFeatureLimit(effectiveTenantId, 'staff.limit');
    const targetStoreId = parsed.data.storeId ?? auth.user.activeStoreId ?? (auth.user.stores[0]?.id ?? null);
    if (targetStoreId === null) {
      throw new ApiError('Pilih outlet sebelum menambahkan akun staf.', 409);
    }
    if (!canAccessStore(auth.user, targetStoreId)) {
      throw new ApiError('Outlet tidak ditemukan atau tidak dapat diakses.', 403);
    }
    const passwordHash = await hashPassword(parsed.data.password);
    const user = await prisma.$transaction(async (transaction) => {
      if (staffLimit !== -1) {
        const currentStaffCount = await transaction.user.count({
          where: { tenantId: effectiveTenantId, isActive: true },
        });
        if (currentStaffCount >= staffLimit) {
          throw new ApiError(
            `Batas kuota staf (${staffLimit}) untuk paket Anda telah tercapai. Silakan upgrade paket untuk menambah staf baru.`,
            403,
          );
        }
      }

      return transaction.user.create({
        data: {
          tenantId: effectiveTenantId,
          name: parsed.data.name,
          email: parsed.data.email.toLowerCase(),
          passwordHash,
          role: parsed.data.role,
          customPermissions: parsed.data.customPermissions ? JSON.stringify(parsed.data.customPermissions) : null,
          storeMemberships: {
            create: { storeId: targetStoreId, role: parsed.data.role },
          },
        },
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          isActive: true,
          customPermissions: true,
        },
      });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    return NextResponse.json(user, { status: 201 });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      return errorResponse(new ApiError('Email sudah terdaftar.', 409), '');
    }
    return errorResponse(error, 'Gagal membuat akun staf.');
  }
}
