'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

/**
 * Reports now lives as a sub-tab inside Settings. This route exists only to
 * forward any old links / bookmarks to /settings?section=reports.
 */
export default function ReportsLegacyRedirect() {
  const router = useRouter();
  useEffect(() => {
    router.replace('/settings?section=reports');
  }, [router]);
  return (
    <div className="flex items-center justify-center py-20 text-sm text-zinc-500">
      Redirecting to Settings → Reports…
    </div>
  );
}
