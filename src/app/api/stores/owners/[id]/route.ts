import { NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';
import { ApiError, errorResponse, parseJsonBody, requireApiUser } from '@/lib/api-utils';
import { hashPassword } from '@/lib/password';
import { prisma } from '@/lib/prisma';
import { storeOwnerUpdateSchema } from '@/lib/laundry-validation';

type Context = { params: Promise<{ id: string }> };

async function deactivateOwner(id: number) {
  return prisma.$transaction(async (transaction) => {
    const owner = await transaction.user.findFirst({
      where: { id, role: 'OWNER' },
      select: { id: true, name: true },
    });
    if (!owner) throw new ApiError('Akun Owner tidak ditemukan.', 404);

    await transaction.store.updateMany({
      where: { ownerId: id },
      data: { ownerId: null },
    });
    await transaction.storeUser.deleteMany({ where: { userId: id } });
    await transaction.session.deleteMany({ where: { userId: id } });
    await transaction.user.update({
      where: { id },
      data: { isActive: false },
    });
    return owner;
  });
}

export async function PATCH(request: Request, context: Context) {
  const auth = await requireApiUser(['SUPER_OWNER']);
  if (auth.response) return auth.response;

  const parsed = await parseJsonBody(request, storeOwnerUpdateSchema);
  if (parsed.response) return parsed.response;
  const id = Number((await context.params).id);
  if (!Number.isSafeInteger(id) || id < 1) {
    return NextResponse.json({ error: 'ID akun Owner tidak valid.' }, { status: 400 });
  }

  try {
    const target = await prisma.user.findFirst({
      where: { id, role: 'OWNER' },
      select: { id: true },
    });
    if (!target) throw new ApiError('Akun Owner tidak ditemukan.', 404);
    if (parsed.data.isActive === false) {
      await deactivateOwner(id);
      return NextResponse.json({ success: true, message: 'Akun Owner dinonaktifkan dan sesi aktif dicabut.' });
    }

    const passwordHash = parsed.data.password
      ? await hashPassword(parsed.data.password)
      : undefined;
    const owner = await prisma.$transaction(async (transaction) => {
      const updatedOwner = await transaction.user.update({
        where: { id },
        data: {
          name: parsed.data.name,
          email: parsed.data.email?.toLowerCase(),
          isActive: parsed.data.isActive,
          ...(passwordHash ? { passwordHash } : {}),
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
      if (passwordHash) {
        await transaction.session.deleteMany({ where: { userId: id } });
      }
      return updatedOwner;
    });
    return NextResponse.json(owner);
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      return errorResponse(new ApiError('Email sudah terdaftar.', 409), '');
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
      return errorResponse(new ApiError('Akun Owner tidak ditemukan.', 404), '');
    }
    return errorResponse(error, 'Gagal memperbarui akun Owner.');
  }
}

export async function DELETE(_request: Request, context: Context) {
  const auth = await requireApiUser(['SUPER_OWNER']);
  if (auth.response) return auth.response;

  const id = Number((await context.params).id);
  if (!Number.isSafeInteger(id) || id < 1) {
    return NextResponse.json({ error: 'ID akun Owner tidak valid.' }, { status: 400 });
  }

  try {
    const owner = await deactivateOwner(id);
    return NextResponse.json({
      success: true,
      message: `Akun Owner ${owner.name} dinonaktifkan; riwayat operasional tetap dipertahankan.`,
    });
  } catch (error) {
    return errorResponse(error, 'Gagal menonaktifkan akun Owner.');
  }
}
