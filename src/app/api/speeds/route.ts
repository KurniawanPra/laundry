import { NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';
import { ApiError, errorResponse, parseJsonBody, requireTenantApiUser } from '@/lib/api-utils';
import { speedInputSchema } from '@/lib/laundry-validation';

export async function GET() {
  const auth = await requireTenantApiUser();
  if (auth.response) return auth.response;

  try {
    const speeds = await auth.scopedPrisma.laundrySpeed.findMany({
      where: {
        ...(auth.user.role === 'OWNER' || auth.user.role === 'SUPER_OWNER' ? {} : { isActive: true }),
        ...(auth.user.activeStoreId !== null && {
          OR: [{ storeId: auth.user.activeStoreId }, { storeId: null }],
        }),
      },
      orderBy: { id: 'asc' },
    });
    return NextResponse.json(speeds);
  } catch (error) {
    return errorResponse(error, 'Gagal mengambil pilihan kecepatan laundry.');
  }
}

export async function POST(request: Request) {
  const auth = await requireTenantApiUser(['OWNER'], {
    isWriteOperation: true,
    permission: 'price.edit',
  });
  if (auth.response) return auth.response;
  const parsed = await parseJsonBody(request, speedInputSchema);
  if (parsed.response) return parsed.response;

  try {
    const speed = await auth.scopedPrisma.laundrySpeed.create({
      data: {
        ...parsed.data,
        storeId: auth.user.activeStoreId ?? null,
      },
    });
    return NextResponse.json(speed, { status: 201 });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      return errorResponse(new ApiError('Nama kecepatan sudah digunakan.', 409), '');
    }
    return errorResponse(error, 'Gagal menambahkan kecepatan laundry.');
  }
}
