'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

/**
 * The dedicated /code workspace has been folded into the Servers page —
 * click the "IDE" action on any server card (or "Open IDE" in the detail
 * panel) and code-server opens inline in the right column.
 *
 * Old bookmarks land here and get forwarded to /servers.
 */
export default function CodeLegacyRedirect() {
  const router = useRouter();
  useEffect(() => {
    router.replace('/servers');
  }, [router]);
  return (
    <div className="flex items-center justify-center py-20 text-sm text-zinc-500">
      Redirecting to Servers — pick a host and click <span className="font-medium mx-1">IDE</span>…
    </div>
  );
}
