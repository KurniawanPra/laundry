import { NextResponse } from 'next/server';
import { canUseFeature } from '@/lib/entitlements';
import type { CurrentUser } from '@/lib/auth';
import type { UserRole } from '@/lib/laundry-domain';

export const APP_PERMISSIONS = [
  'order.create',
  'order.update_status',
  'order.delete',
  'order.cancel',
  'payment.receive',
  'cash.close',
  'customer.manage',
  'price.edit',
  'report.view',
  'staff.manage',
  'settings.edit',
] as const;

export type AppPermission = (typeof APP_PERMISSIONS)[number];

export const DEFAULT_ROLE_PERMISSIONS: Record<UserRole, AppPermission[]> = {
  SUPER_OWNER: [
    'order.create',
    'order.update_status',
    'order.delete',
    'order.cancel',
    'payment.receive',
    'cash.close',
    'customer.manage',
    'price.edit',
    'report.view',
    'staff.manage',
    'settings.edit',
  ],
  OWNER: [
    'order.create',
    'order.update_status',
    'order.delete',
    'order.cancel',
    'payment.receive',
    'cash.close',
    'customer.manage',
    'price.edit',
    'report.view',
    'staff.manage',
    'settings.edit',
  ],
  PETUGAS: [
    'order.create',
    'order.update_status',
    'payment.receive',
    'customer.manage',
    'cash.close',
  ],
  CASHIER: [
    'order.create',
    'order.update_status',
    'payment.receive',
    'customer.manage',
    'report.view',
    'cash.close',
  ],
  WASHER: [
    'order.update_status',
  ],
};

/**
 * Mapping permissions to required tenant feature flag.
 * If a permission is tied to a feature flag, the tenant MUST have that feature enabled
 * before any user (even Owner) can use it or before Owner can grant it to staff.
 */
export const PERMISSION_FEATURE_MAPPING: Partial<Record<AppPermission, string>> = {
  'report.view': 'report.profit_loss',
};

/**
 * Checks whether an Owner can assign a specific permission to staff in their tenant.
 * Owner can only assign permissions if the corresponding feature is active in the tenant!
 */
export async function canAssignPermissionToStaff(
  tenantId: number,
  permission: AppPermission,
): Promise<boolean> {
  const requiredFeature = PERMISSION_FEATURE_MAPPING[permission];
  if (!requiredFeature) return true;
  return canUseFeature(tenantId, requiredFeature);
}

/**
 * Two-layer permission evaluator:
 * 1. Layer 1: canUseFeature (Tenant level)
 * 2. Layer 2: hasPermission (User role & custom permissions level)
 */
export async function hasPermission(
  user: CurrentUser,
  permission: AppPermission,
): Promise<{ allowed: boolean; reason?: 'permission_denied' | 'feature_not_available' }> {
  // Layer 1: Check Tenant-level Feature Flag
  if (user.tenantId && user.role !== 'SUPER_OWNER') {
    const requiredFeature = PERMISSION_FEATURE_MAPPING[permission];
    if (requiredFeature) {
      const featureAvailable = await canUseFeature(user.tenantId, requiredFeature);
      if (!featureAvailable) {
        return { allowed: false, reason: 'feature_not_available' };
      }
    }
  }

  // Layer 2: User Role & Custom Permissions
  if (user.role === 'SUPER_OWNER' || user.role === 'OWNER') {
    return { allowed: true };
  }

  // Check custom granted permissions for staff
  if (user.customPermissions && user.customPermissions.includes(permission)) {
    return { allowed: true };
  }

  // Check default role permissions
  const rolePerms = DEFAULT_ROLE_PERMISSIONS[user.role] ?? [];
  if (rolePerms.includes(permission)) {
    return { allowed: true };
  }

  return { allowed: false, reason: 'permission_denied' };
}

/**
 * Endpoint guard that enforces 2-layer permission check and returns HTTP 403 on failure.
 */
export async function requirePermission(
  user: CurrentUser,
  permission: AppPermission,
): Promise<NextResponse | null> {
  const result = await hasPermission(user, permission);
  if (!result.allowed) {
    if (result.reason === 'feature_not_available') {
      return NextResponse.json(
        {
          error: `Fitur untuk hak akses '${permission}' tidak tersedia dalam paket langganan toko Anda.`,
          code: 'feature_not_available',
          permission,
          upgradeRequired: true,
        },
        { status: 403 },
      );
    }
    return NextResponse.json(
      {
        error: `Anda tidak memiliki izin ('${permission}') untuk melakukan tindakan ini.`,
        code: 'permission_denied',
        permission,
      },
      { status: 403 },
    );
  }
  return null;
}
