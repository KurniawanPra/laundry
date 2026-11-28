import { NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';
import { ApiError, errorResponse, parseJsonBody, requireApiUser } from '@/lib/api-utils';
import { hashPassword } from '@/lib/password';
import { prisma } from '@/lib/prisma';
import { storeOwnerInputSchema } from '@/lib/laundry-validation';

export async function GET(request: Request) {
  const auth = await requireApiUser(['SUPER_OWNER']);
  if (auth.response) return auth.response;

  const tenantParam = new URL(request.url).searchParams.get('tenantId');
  const tenantId = tenantParam === null ? undefined : Number(tenantParam);
  if (tenantParam !== null && (!Number.isSafeInteger(tenantId) || (tenantId ?? 0) < 1)) {
    return NextResponse.json({ error: 'ID tenant tidak valid.' }, { status: 400 });
  }

  try {
    const owners = await prisma.user.findMany({
      where: {
        role: 'OWNER',
        ...(tenantId ? { tenantId } : {}),
      },
      select: {
        id: true,
        tenantId: true,
        name: true,
        email: true,
        role: true,
        isActive: true,
        ownedStore: { select: { id: true, name: true, code: true, isActive: true } },
      },
      orderBy: [{ isActive: 'desc' }, { name: 'asc' }],
    });
    return NextResponse.json(owners);
  } catch (error) {
    return errorResponse(error, 'Gagal memuat akun Owner.');
  }
}

export async function POST(request: Request) {
  const auth = await requireApiUser(['SUPER_OWNER']);
  if (auth.response) return auth.response;

  const parsed = await parseJsonBody(request, storeOwnerInputSchema);
  if (parsed.response) return parsed.response;

  try {
    const passwordHash = await hashPassword(parsed.data.password);
    const owner = await prisma.$transaction(async (transaction) => {
      const store = await transaction.store.findUnique({
        where: { id: parsed.data.storeId },
        select: { id: true, tenantId: true, ownerId: true, isActive: true },
      });
      if (!store || !store.isActive || store.tenantId === null) {
        throw new ApiError('Pilih cabang aktif yang terhubung ke tenant SaaS.', 404);
      }

      const created = await transaction.user.create({
        data: {
          tenantId: store.tenantId,
          name: parsed.data.name,
          email: parsed.data.email.toLowerCase(),
          passwordHash,
          role: 'OWNER',
        },
        select: {
          id: true,
          tenantId: true,
          name: true,
          email: true,
          role: true,
          isActive: true,
        },
      });

      if (store.ownerId !== null) {
        await transaction.storeUser.deleteMany({
          where: { userId: store.ownerId, storeId: store.id },
        });
      }
      await transaction.store.update({
        where: { id: store.id },
        data: { ownerId: created.id },
      });
      await transaction.storeUser.create({
        data: { userId: created.id, storeId: store.id, role: 'OWNER' },
      });
      return created;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    return NextResponse.json(owner, { status: 201 });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      return errorResponse(new ApiError('Email sudah terdaftar.', 409), '');
    }
    return errorResponse(error, 'Gagal membuat akun Owner.');
  }
}
