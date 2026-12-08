import 'server-only';

import { after } from 'next/server';

export function reportUnexpectedError(error: unknown) {
  if (!process.env.NEXT_PUBLIC_SENTRY_DSN) return;

  after(async () => {
    try {
      const { captureException, flush } = await import('./sentry-runtime');
      captureException(error);
      await flush(2_000);
    } catch {
      // Monitoring failures should not affect the application response.
    }
  });
}
