import type { CurrentUser } from '@/lib/auth';

type StoreAccessUser = Pick<CurrentUser, 'role' | 'tenantId' | 'activeStoreId' | 'stores'>;

export function getStoreAssignmentFilter(user: Pick<CurrentUser, 'id' | 'role'>) {
  if (user.role === 'OWNER') return { ownerId: user.id };
  if (user.role === 'SUPER_OWNER') return {};
  return { users: { some: { userId: user.id } } };
}

export function resolveTenantContext(
  user: Pick<CurrentUser, 'role' | 'tenantId' | 'tenant'>,
  activeStoreId: number | null,
  selectedStoreTenant: CurrentUser['tenant'],
) {
  if (user.role === 'SUPER_OWNER' && user.tenantId === null && activeStoreId !== null && selectedStoreTenant) {
    return { tenantId: selectedStoreTenant.id, tenant: selectedStoreTenant };
  }
  return { tenantId: user.tenantId, tenant: user.tenant };
}

export function resolveActiveStoreId(
  user: Pick<CurrentUser, 'role' | 'tenantId' | 'stores'>,
  cookieValue: string | undefined,
): number | null {
  if (cookieValue === 'all' && user.role === 'SUPER_OWNER' && user.tenantId === null) {
    return null;
  }

  const requestedId = cookieValue ? Number(cookieValue) : NaN;
  if (Number.isSafeInteger(requestedId) && user.stores.some((store) => store.id === requestedId)) {
    return requestedId;
  }
  return user.stores[0]?.id ?? null;
}

export function getAccessibleStoreIds(user: StoreAccessUser): number[] | null {
  if (user.role === 'SUPER_OWNER' && user.tenantId === null && user.activeStoreId === null) {
    return null;
  }

  const storeIds = user.stores.map((store) => store.id);
  if (user.activeStoreId !== null) {
    return storeIds.includes(user.activeStoreId) ? [user.activeStoreId] : [];
  }
  return storeIds;
}

export function canAccessStore(user: StoreAccessUser, storeId: number): boolean {
  const storeIds = getAccessibleStoreIds(user);
  return storeIds === null || storeIds.includes(storeId);
}
