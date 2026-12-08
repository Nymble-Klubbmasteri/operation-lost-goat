if (process.env.NEXT_PUBLIC_SENTRY_DSN) {
  void import('./app/lib/sentry-runtime').catch(() => undefined);
}
