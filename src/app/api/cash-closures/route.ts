import { NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';
import { ApiError, errorResponse, parseJsonBody, requireTenantApiUser } from '@/lib/api-utils';
import { getBusinessDateRange, todayBusinessDate } from '@/lib/business-date';
import { cashClosureInputSchema } from '@/lib/laundry-validation';

export async function GET(request: Request) {
  const auth = await requireTenantApiUser(['OWNER', 'CASHIER'], { permission: 'report.view' });
  if (auth.response) return auth.response;
  if (auth.user.activeStoreId === null) {
    return NextResponse.json({ error: 'Pilih outlet untuk melihat tutup kas.', code: 'store_required' }, { status: 409 });
  }

  try {
    const url = new URL(request.url);
    const { date, businessDate, start, end } = getBusinessDateRange(
      url.searchParams.get('date') ?? todayBusinessDate(),
    );
    const closures = await auth.scopedPrisma.cashClosure.findMany({
      where: { businessDate, storeId: auth.user.activeStoreId },
      include: { staff: { select: { id: true, name: true } } },
      orderBy: { createdAt: 'asc' },
    });
    const totals = await auth.scopedPrisma.payment.groupBy({
      by: ['method'],
      where: {
        tenantId: auth.tenantId,
        paidAt: { gte: start, lt: end },
        order: { storeId: auth.user.activeStoreId },
      },
      _sum: { amount: true },
    });
    return NextResponse.json({ date, closures, paymentTotals: totals });
  } catch (error) {
    return errorResponse(error, 'Gagal mengambil tutup kas.');
  }
}

export async function POST(request: Request) {
  const auth = await requireTenantApiUser(['OWNER', 'CASHIER', 'PETUGAS'], {
    isWriteOperation: true,
    permission: 'cash.close',
  });
  if (auth.response) return auth.response;
  if (auth.user.activeStoreId === null) {
    return NextResponse.json({ error: 'Pilih outlet sebelum menutup kas.', code: 'store_required' }, { status: 409 });
  }
  const parsed = await parseJsonBody(request, cashClosureInputSchema);
  if (parsed.response) return parsed.response;

  try {
    const { businessDate, start, end } = getBusinessDateRange(parsed.data.businessDate);
    const [payments, orderCount] = await Promise.all([
      auth.scopedPrisma.payment.groupBy({
        by: ['method'],
        where: {
          tenantId: auth.tenantId,
          paidAt: { gte: start, lt: end },
          order: { storeId: auth.user.activeStoreId },
        },
        _sum: { amount: true },
      }),
      auth.scopedPrisma.order.count({
        where: { storeId: auth.user.activeStoreId, createdAt: { gte: start, lt: end } },
      }),
    ]);
    const amounts = { CASH: 0, TRANSFER: 0, QRIS: 0 };
    for (const payment of payments) amounts[payment.method] = payment._sum.amount ?? 0;
    const closure = await auth.scopedPrisma.cashClosure.create({
      data: {
        businessDate,
        staffId: auth.user.id,
        orderCount,
        cashTotal: amounts.CASH,
        transferTotal: amounts.TRANSFER,
        qrisTotal: amounts.QRIS,
        cashCounted: parsed.data.cashCounted,
        cashDifference: parsed.data.cashCounted - amounts.CASH,
        notes: parsed.data.notes || null,
        storeId: auth.user.activeStoreId ?? null,
      },
    });
    return NextResponse.json(closure, { status: 201 });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      return errorResponse(new ApiError('Tutup kas untuk tanggal dan staf ini sudah ada.', 409), '');
    }
    return errorResponse(error, 'Gagal menyimpan tutup kas.');
  }
}
