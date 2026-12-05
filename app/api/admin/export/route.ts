import { auth } from '@/auth';
import { NextRequest } from 'next/server';
import { fetchPaidEventsForExport } from '@/app/lib/data';
import { CalendarDate } from '@/app/lib/calendar-date';
import { Data, Effect, Schema } from 'effect';

const DateRange = Schema.Struct({
  from: CalendarDate,
  to: CalendarDate,
}).check(Schema.makeFilter(({ from, to }) => from <= to));
const decodeDateRange = Schema.decodeUnknownEffect(DateRange);

class PaidEventsReadError extends Data.TaggedError('PaidEventsReadError') {}

// Tabs opened before deployment can still send the old form's Date.toDateString() value.
function normalizeExportDate(value: string | null) {
  if (!value) return value;
  const parsed = new Date(value);
  if (!Number.isFinite(parsed.getTime()) || parsed.toDateString() !== value) return value;
  const utc = new Date(`${value} UTC`);
  return Number.isFinite(utc.getTime()) ? utc.toISOString().slice(0, 10) : value;
}

const exportPaidEvents = Effect.fn('exportPaidEvents')(function* (query: URLSearchParams) {
  const { from, to } = yield* decodeDateRange({
    from: normalizeExportDate(query.get('date_from')),
    to: normalizeExportDate(query.get('date_to')),
  });
  return yield* Effect.tryPromise({
    try: () => fetchPaidEventsForExport(from, to),
    catch: () => new PaidEventsReadError(),
  });
});

export async function GET(request: NextRequest) {
  const session = await auth();
  if (!session?.user.role) {
    return new Response('', {
      status: 404,
    });
  }
  if (session.user.admin !== 'Yes') {
    return new Response('', {
      status: 404,
    });
  }
  return Effect.runPromise(
    exportPaidEvents(request.nextUrl.searchParams).pipe(
      Effect.match({
        onSuccess: (events) => Response.json(events),
        onFailure: (error) =>
          error._tag === 'SchemaError'
            ? Response.json({ error: 'invalid_date_range' }, { status: 400 })
            : Response.json({ error: 'export_failed' }, { status: 500 }),
      }),
    ),
  );
}
