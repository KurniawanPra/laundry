import { NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';
import { ApiError, errorResponse, parseJsonBody, requireTenantApiUser } from '@/lib/api-utils';
import { canAssignPermissionToStaff } from '@/lib/rbac';
import { prisma } from '@/lib/prisma';
import { getAccessibleStoreIds } from '@/lib/store-access';
import { staffUpdateSchema } from '@/lib/laundry-validation';

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requireTenantApiUser(['OWNER'], {
    isWriteOperation: true,
    permission: 'staff.manage',
  });
  if (auth.response) return auth.response;
  const parsed = await parseJsonBody(request, staffUpdateSchema);
  if (parsed.response) return parsed.response;
  const { id: rawId } = await params;
  const id = Number(rawId);
  if (!Number.isSafeInteger(id) || id < 1) {
    return NextResponse.json({ error: 'ID petugas tidak valid.' }, { status: 400 });
  }
  const data = parsed.data;

  try {
    const accessibleStoreIds = getAccessibleStoreIds(auth.user);
    const target = await prisma.user.findFirst({
      where: {
        id,
        tenantId: auth.tenantId,
        storeMemberships: {
          some: { storeId: { in: accessibleStoreIds ?? [] } },
        },
      },
    });
    if (!target) throw new ApiError('Akun petugas tidak ditemukan atau bukan milik tenant Anda.', 404);
    if (target.role === 'OWNER') {
      throw new ApiError('Akun Owner dikelola melalui Master Data Pemilik.', 403);
    }

    if (target.id === auth.user.id && (data.isActive === false || data.role !== undefined)) {
      throw new ApiError('Anda tidak dapat menonaktifkan atau menurunkan peran akun sendiri.', 400);
    }

    let customPermissionsData: string | undefined;
    if (data.customPermissions !== undefined) {
      // Validate that each custom permission is permitted by tenant's active features
      for (const perm of data.customPermissions) {
        const canAssign = await canAssignPermissionToStaff(auth.tenantId, perm);
        if (!canAssign) {
          return NextResponse.json(
            {
              error: `Izin '${perm}' tidak dapat diberikan karena fiturnya tidak aktif dalam paket langganan toko Anda.`,
              code: 'feature_not_available',
              permission: perm,
              upgradeRequired: true,
            },
            { status: 403 },
          );
        }
      }
      customPermissionsData = JSON.stringify(data.customPermissions);
    }

    const user = await prisma.$transaction(async (transaction) => {
      const updated = await transaction.user.update({
        where: { id },
        data: {
          name: data.name,
          role: data.role,
          isActive: data.isActive,
          ...(customPermissionsData !== undefined ? { customPermissions: customPermissionsData } : {}),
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
      if (data.role !== undefined) {
        await transaction.storeUser.updateMany({
          where: { userId: id, storeId: { in: accessibleStoreIds ?? [] } },
          data: { role: data.role },
        });
      }
      return updated;
    });
    return NextResponse.json(user);
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
      return errorResponse(new ApiError('Akun petugas tidak ditemukan.', 404), '');
    }
    return errorResponse(error, 'Gagal memperbarui akun petugas.');
  }
}
