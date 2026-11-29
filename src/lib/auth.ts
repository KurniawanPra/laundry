import { createHash, randomBytes } from 'node:crypto';
import { cookies } from 'next/headers';
import { prisma } from '@/lib/prisma';
import type { UserRole } from '@/lib/laundry-domain';
import { getStoreAssignmentFilter, resolveActiveStoreId, resolveTenantContext } from '@/lib/store-access';

export const SESSION_COOKIE = 'laundry_session';
export const ACTIVE_STORE_COOKIE = 'laundry_active_store';
export const IMPERSONATE_TENANT_COOKIE = 'laundry_impersonate_tenant';
const sessionLifetimeMs = 7 * 24 * 60 * 60 * 1000;

function tokenHash(token: string) {
  return createHash('sha256').update(token).digest('hex');
}

export async function createSession(userId: number) {
  const token = randomBytes(32).toString('base64url');
  const expiresAt = new Date(Date.now() + sessionLifetimeMs);
  await prisma.session.create({
    data: { userId, tokenHash: tokenHash(token), expiresAt },
  });
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    expires: expiresAt,
  });
}

export async function clearSession() {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  if (token) {
    await prisma.session.deleteMany({ where: { tokenHash: tokenHash(token) } });
  }
  cookieStore.delete(SESSION_COOKIE);
  cookieStore.delete(ACTIVE_STORE_COOKIE);
  cookieStore.delete(IMPERSONATE_TENANT_COOKIE);
}

export type StoreSummary = {
  id: number;
  code: string;
  name: string;
  address?: string | null;
  isActive?: boolean;
};

export type TenantSummary = {
  id: number;
  name: string;
  slug: string;
  status: 'TRIAL' | 'ACTIVE' | 'SUSPENDED' | 'EXPIRED';
  trialEndsAt?: Date | null;
  planId?: number | null;
};

export type CurrentUser = {
  id: number;
  name: string;
  email: string;
  role: UserRole;
  isActive: boolean;
  tenantId: number | null;
  tenant: TenantSummary | null;
  customPermissions: string[];
  isImpersonating?: boolean;
  activeStoreId: number | null;
  activeStore: StoreSummary | null;
  stores: StoreSummary[];
};

export async function getCurrentUser(): Promise<CurrentUser | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  if (!token) return null;

  const session = await prisma.session.findUnique({
    where: { tokenHash: tokenHash(token) },
    select: {
      expiresAt: true,
      user: {
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          isActive: true,
          tenantId: true,
          customPermissions: true,
          tenant: {
            select: {
              id: true,
              name: true,
              slug: true,
              status: true,
              trialEndsAt: true,
              planId: true,
            },
          },
        },
      },
    },
  });

  if (!session || session.expiresAt <= new Date() || !session.user.isActive) return null;

  const rawUser = session.user;
  let effectiveTenantId = rawUser.tenantId;
  let effectiveTenant: TenantSummary | null = rawUser.tenant;
  const isImpersonating = false;

  // Requirement: Cookie impersonasi hanya berlaku untuk Super Owner dan dinonaktifkan sementara sampai Fase 4
  // Akan diaktifkan kembali pada Fase 4 bersamaan dengan pembuatan panel Super Owner (/admin).

  let accessibleStores: StoreSummary[] = [];

  if (rawUser.role === 'SUPER_OWNER' && !effectiveTenantId) {
    // SUPER_OWNER global view
    accessibleStores = await prisma.store.findMany({
      where: { isActive: true },
      select: { id: true, code: true, name: true, address: true, isActive: true },
      orderBy: { name: 'asc' },
    });
  } else if (effectiveTenantId) {
    // Branch Owners can only select outlets assigned to their account.
    accessibleStores = await prisma.store.findMany({
      where: {
        tenantId: effectiveTenantId,
        isActive: true,
        ...getStoreAssignmentFilter(rawUser),
      },
      select: { id: true, code: true, name: true, address: true, isActive: true },
      orderBy: { name: 'asc' },
    });
  }

  const activeStoreId = resolveActiveStoreId(
    { role: rawUser.role, tenantId: effectiveTenantId, stores: accessibleStores },
    cookieStore.get(ACTIVE_STORE_COOKIE)?.value,
  );

  const activeStore = activeStoreId
    ? accessibleStores.find((s) => s.id === activeStoreId) ?? null
    : null;

  if (rawUser.role === 'SUPER_OWNER' && rawUser.tenantId === null && activeStoreId !== null) {
    const selectedStore = await prisma.store.findUnique({
      where: { id: activeStoreId },
      select: {
        tenant: {
          select: {
            id: true,
            name: true,
            slug: true,
            status: true,
            trialEndsAt: true,
            planId: true,
          },
        },
      },
    });
    const tenantContext = resolveTenantContext(rawUser, activeStoreId, selectedStore?.tenant ?? null);
    effectiveTenantId = tenantContext.tenantId;
    effectiveTenant = tenantContext.tenant;
  }

  let parsedPermissions: string[] = [];
  if (rawUser.customPermissions) {
    try {
      const parsed = JSON.parse(rawUser.customPermissions);
      if (Array.isArray(parsed)) parsedPermissions = parsed;
    } catch {
      // ignore
    }
  }

  return {
    id: rawUser.id,
    name: rawUser.name,
    email: rawUser.email,
    role: rawUser.role,
    isActive: rawUser.isActive,
    tenantId: effectiveTenantId,
    tenant: effectiveTenant,
    customPermissions: parsedPermissions,
    isImpersonating,
    activeStoreId,
    activeStore,
    stores: accessibleStores,
  };
}

export function hasRole(role: UserRole, allowedRoles: UserRole[]) {
  if (role === 'SUPER_OWNER') return true;
  return allowedRoles.includes(role);
}
