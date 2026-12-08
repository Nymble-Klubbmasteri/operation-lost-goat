import type { Instrumentation } from 'next';

export async function register() {
  if (process.env.NEXT_PUBLIC_SENTRY_DSN) {
    await import('./app/lib/sentry-runtime');
  }
}

export const onRequestError: Instrumentation.onRequestError = async (...args) => {
  if (process.env.NEXT_PUBLIC_SENTRY_DSN) {
    const { captureRequestError } = await import('./app/lib/sentry-runtime');
    captureRequestError(...args);
  }
};
