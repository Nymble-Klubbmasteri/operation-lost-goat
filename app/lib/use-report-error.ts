'use client';

import { useEffect } from 'react';

export function useReportError(error: Error & { digest?: string }) {
  useEffect(() => {
    // Next also invokes onRequestError for errors represented by a server digest.
    if (process.env.NEXT_PUBLIC_SENTRY_DSN && !error.digest) {
      void import('./sentry-runtime')
        .then(({ captureException }) => captureException(error))
        .catch(() => undefined);
    }
  }, [error]);
}
