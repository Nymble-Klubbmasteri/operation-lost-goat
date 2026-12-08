import type { ErrorEvent } from '@sentry/nextjs';

export function sanitizeErrorEvent(event: ErrorEvent): ErrorEvent | null {
  const exceptions = event.exception?.values;
  if (!exceptions?.length) return null;

  // Send diagnostics about the code path. Exception text, request data, and local variables can contain user data.
  return {
    type: undefined,
    event_id: event.event_id,
    timestamp: event.timestamp,
    platform: event.platform,
    environment: event.environment,
    release: event.release,
    debug_meta: event.debug_meta,
    exception: {
      values: exceptions.map(({ type, mechanism, stacktrace }) => ({
        type,
        value: 'Application error',
        mechanism: mechanism && { type: mechanism.type, handled: mechanism.handled },
        stacktrace: stacktrace?.frames && {
          frames: stacktrace.frames.map(({ filename, function: name, lineno, colno, in_app }) => ({
            filename: filename?.split(/[?#]/, 1)[0],
            function: name,
            lineno,
            colno,
            in_app,
          })),
        },
      })),
    },
  };
}
