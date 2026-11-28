import { NextResponse } from 'next/server';
import { errorResponse, requireApiUser } from '@/lib/api-utils';
import { prisma } from '@/lib/prisma';

export async function GET() {
  const auth = await requireApiUser(['SUPER_OWNER']);
  if (auth.response) return auth.response;

  try {
    const tenants = await prisma.tenant.findMany({
      select: {
        id: true,
        name: true,
        slug: true,
        status: true,
        planId: true,
        _count: { select: { stores: true } },
      },
      orderBy: { name: 'asc' },
    });
    return NextResponse.json(tenants.map(({ _count, ...tenant }) => ({
      ...tenant,
      storeCount: _count.stores,
    })));
  } catch (error) {
    return errorResponse(error, 'Gagal memuat daftar tenant SaaS.');
  }
}
