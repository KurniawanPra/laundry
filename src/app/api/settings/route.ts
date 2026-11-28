import { NextResponse } from 'next/server';
import { errorResponse, parseJsonBody, requireTenantApiUser } from '@/lib/api-utils';
import { prisma } from '@/lib/prisma';
import { settingUpdateSchema } from '@/lib/laundry-validation';

const uncollectedReadyDaysKey = 'uncollectedReadyDays';

export async function GET() {
  const auth = await requireTenantApiUser();
  if (auth.response) return auth.response;
  const setting = await prisma.appSetting.findFirst({
    where: {
      tenantId: auth.tenantId,
      key: uncollectedReadyDaysKey,
    },
  });
  return NextResponse.json({
    uncollectedReadyDays: Number(setting?.value ?? 7),
  });
}

export async function PATCH(request: Request) {
  const auth = await requireTenantApiUser(['OWNER'], {
    isWriteOperation: true,
    permission: 'settings.edit',
  });
  if (auth.response) return auth.response;
  const parsed = await parseJsonBody(request, settingUpdateSchema);
  if (parsed.response) return parsed.response;

  try {
    const setting = await prisma.appSetting.upsert({
      where: {
        tenantId_key: {
          tenantId: auth.tenantId,
          key: uncollectedReadyDaysKey,
        },
      },
      update: { value: String(parsed.data.uncollectedReadyDays), updatedById: auth.user.id },
      create: {
        tenantId: auth.tenantId,
        key: uncollectedReadyDaysKey,
        value: String(parsed.data.uncollectedReadyDays),
        updatedById: auth.user.id,
      },
    });
    return NextResponse.json({ uncollectedReadyDays: Number(setting.value) });
  } catch (error) {
    return errorResponse(error, 'Gagal menyimpan pengaturan.');
  }
}
