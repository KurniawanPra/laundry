import OwnerOnlyBoundary from '@/components/OwnerOnlyBoundary';
import SettingsClient from '@/components/SettingsClient';

export default function NewMasterServicePage() {
  return (
    <OwnerOnlyBoundary>
      <SettingsClient section="new-service" />
    </OwnerOnlyBoundary>
  );
}
