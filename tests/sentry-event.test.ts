import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sanitizeErrorEvent } from '../app/lib/sentry-event.ts';

test('Sentry gets the error type and stack without user data or raw exception messages', () => {
  const marker = 'fixture-private-value';
  const report = sanitizeErrorEvent({
    type: undefined,
    event_id: 'fixture-event',
    environment: 'production',
    user: { email: marker },
    request: { url: marker, data: marker },
    breadcrumbs: [{ message: marker }],
    extra: { sql: marker },
    contexts: { nextjs: { route: marker } },
    tags: { member: marker },
    exception: {
      values: [
        {
          type: 'TypeError',
          value: marker,
          stacktrace: {
            frames: [
              {
                filename: `https://nkm.example.test/client.js?query=${marker}`,
                abs_path: marker,
                function: 'load',
                lineno: 8,
                colno: 2,
                vars: { value: marker },
                context_line: marker,
              },
            ],
          },
        },
      ],
    },
  });
  assert.ok(report);
  assert.equal(report.event_id, 'fixture-event');
  assert.equal(report.environment, 'production');
  assert.equal(report.exception?.values?.[0]?.type, 'TypeError');
  assert.deepEqual(report.exception?.values?.[0]?.stacktrace?.frames?.[0], {
    filename: 'https://nkm.example.test/client.js',
    function: 'load',
    lineno: 8,
    colno: 2,
    in_app: undefined,
  });
  assert.ok(!JSON.stringify(report).includes(marker));
});

test('message-only events are dropped', () => {
  assert.equal(sanitizeErrorEvent({ type: undefined, message: 'Fixture message' }), null);
});
