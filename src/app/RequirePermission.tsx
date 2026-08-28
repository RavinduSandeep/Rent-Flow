import type { ReactNode } from 'react';
import { useAuth } from '@/features/auth/authStore';
import type { Capability } from '@/domain/permissions';
import { EmptyState } from '@/components/ui';

// Guards a page/element by capability (§4). Read-only roles simply see a notice.
export function RequirePermission({ cap, children }: { cap: Capability; children: ReactNode }) {
  const can = useAuth((s) => s.can);
  if (!can(cap)) {
    return <EmptyState title="You don't have permission to view this section" hint="Contact an administrator if you need access." />;
  }
  return <>{children}</>;
}
