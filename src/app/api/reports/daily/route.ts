import { NextResponse } from 'next/server';
import { errorResponse, requireTenantApiUser } from '@/lib/api-utils';
import { getBusinessDateRange, todayBusinessDate } from '@/lib/business-date';
import { prisma } from '@/lib/prisma';

export async function GET(request: Request) {
  const auth = await requireTenantApiUser(undefined, { permission: 'report.view' });
  if (auth.response) return auth.response;
  if (auth.user.activeStoreId === null) {
    return NextResponse.json({ error: 'Pilih outlet untuk melihat laporan.', code: 'store_required' }, { status: 409 });
  }

  try {
    const url = new URL(request.url);
    const { date, start, end } = getBusinessDateRange(
      url.searchParams.get('date') ?? todayBusinessDate(),
    );
    const [orderCount, paymentTotals, payments] = await Promise.all([
      prisma.order.count({
        where: {
          tenantId: auth.tenantId,
          storeId: auth.user.activeStoreId,
          createdAt: { gte: start, lt: end },
        },
      }),
      prisma.payment.groupBy({
        by: ['method'],
        where: {
          tenantId: auth.tenantId,
          paidAt: { gte: start, lt: end },
          order: { storeId: auth.user.activeStoreId },
        },
        _sum: { amount: true },
      }),
      prisma.payment.findMany({
        where: {
          tenantId: auth.tenantId,
          paidAt: { gte: start, lt: end },
          order: { storeId: auth.user.activeStoreId },
        },
        select: { orderId: true },
        distinct: ['orderId'],
      }),
    ]);

    const totals = { CASH: 0, TRANSFER: 0, QRIS: 0 };
    for (const payment of paymentTotals) totals[payment.method] = payment._sum.amount ?? 0;
    return NextResponse.json({
      date,
      orderCount,
      paidOrderCount: payments.length,
      paymentTotals: totals,
      totalPaid: totals.CASH + totals.TRANSFER + totals.QRIS,
    });
  } catch (error) {
    return errorResponse(error, 'Gagal mengambil laporan harian.');
  }
}
