import { auth } from '@/auth';
import { NextRequest } from 'next/server';
import { loadPaidEventExport } from '@/app/lib/paid-event-export';
import { CalendarDate } from '@/app/lib/calendar-date';
import { Effect, Schema } from 'effect';
import { reportUnexpectedError } from '@/app/lib/report-unexpected-error';

const DateRange = Schema.Struct({
  from: CalendarDate,
  to: CalendarDate,
}).check(Schema.makeFilter(({ from, to }) => from <= to));
const decodeDateRange = Schema.decodeUnknownEffect(DateRange);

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
  return yield* loadPaidEventExport(from, to);
});

export async function GET(request: NextRequest) {
  const session = await auth();
  if (!session?.user.role) {
    return new Response('', {
      status: 404,
    });
  }
  if (!session.user.isAdmin) {
    return new Response('', {
      status: 404,
    });
  }
  return Effect.runPromise(
    exportPaidEvents(request.nextUrl.searchParams).pipe(
      Effect.match({
        onSuccess: (events) =>
          Response.json(
            events.map((event) => ({
              ...event,
              // The download historically serializes local midnight as an ISO timestamp.
              date: new Date(`${event.date}T00:00:00`).toISOString(),
            })),
          ),
        onFailure: (error) => {
          if (error._tag === 'SchemaError') {
            return Response.json({ error: 'invalid_date_range' }, { status: 400 });
          }
          reportUnexpectedError(error);
          return Response.json({ error: 'export_failed' }, { status: 500 });
        },
      }),
    ),
  );
}
