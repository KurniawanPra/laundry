import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { connection } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import TenantManagementClient from '@/components/TenantManagementClient';

export default function OwnersPage() {
  return (
    <Suspense fallback={<div aria-label="Memuat data pemilik" className="min-h-48 animate-pulse bg-neutral-100 dark:bg-neutral-800" />}>
      <AuthorizedOwnersPage />
    </Suspense>
  );
}

async function AuthorizedOwnersPage() {
  await connection();
  const user = await getCurrentUser();
  if (!user || user.role !== 'SUPER_OWNER') {
    redirect('/');
  }
  return <TenantManagementClient view="owners" />;
}
