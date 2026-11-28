import { NextResponse } from 'next/server';
import { ApiError, errorResponse, parseJsonBody, requireTenantApiUser } from '@/lib/api-utils';
import { prisma } from '@/lib/prisma';
import { getAccessibleStoreIds } from '@/lib/store-access';
import { complaintInputSchema } from '@/lib/laundry-validation';

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requireTenantApiUser();
  if (auth.response) return auth.response;
  const { id: rawId } = await params;
  const orderId = Number(rawId);
  if (!Number.isSafeInteger(orderId) || orderId < 1) {
    return NextResponse.json({ error: 'ID pesanan tidak valid.' }, { status: 400 });
  }

  const accessibleStoreIds = getAccessibleStoreIds(auth.user);
  const order = await prisma.order.findFirst({
    where: {
      id: orderId,
      tenantId: auth.tenantId,
      ...(accessibleStoreIds !== null && { storeId: { in: accessibleStoreIds } }),
    },
    select: { id: true },
  });
  if (!order) return NextResponse.json({ error: 'Pesanan tidak ditemukan.' }, { status: 404 });

  const complaints = await prisma.complaint.findMany({
    where: { orderId, tenantId: auth.tenantId },
    include: { handledBy: { select: { id: true, name: true } } },
    orderBy: { createdAt: 'desc' },
  });
  return NextResponse.json(complaints);
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requireTenantApiUser(undefined, {
    isWriteOperation: true,
    permission: 'order.update_status',
  });
  if (auth.response) return auth.response;
  const parsed = await parseJsonBody(request, complaintInputSchema);
  if (parsed.response) return parsed.response;
  const { id: rawId } = await params;
  const orderId = Number(rawId);
  if (!Number.isSafeInteger(orderId) || orderId < 1) {
    return NextResponse.json({ error: 'ID pesanan tidak valid.' }, { status: 400 });
  }

  try {
    const accessibleStoreIds = getAccessibleStoreIds(auth.user);
    const orderExists = await prisma.order.findFirst({
      where: {
        id: orderId,
        tenantId: auth.tenantId,
        ...(accessibleStoreIds !== null && { storeId: { in: accessibleStoreIds } }),
      },
      select: { id: true },
    });
    if (!orderExists) throw new ApiError('Pesanan tidak ditemukan.', 404);
    const complaint = await prisma.complaint.create({
      data: {
        tenantId: auth.tenantId,
        orderId,
        ...parsed.data,
      },
      include: { handledBy: { select: { id: true, name: true } } },
    });
    return NextResponse.json(complaint, { status: 201 });
  } catch (error) {
    return errorResponse(error, 'Gagal mencatat komplain.');
  }
}
