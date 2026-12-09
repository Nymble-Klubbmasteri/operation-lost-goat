import { sql } from '@vercel/postgres';
import { Data, Effect, Result, Schema, SchemaIssue } from 'effect';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { auth } from '@/auth';
import { CalendarDate } from './calendar-date';
import { event_types, eventTypeIsPaid } from './utils';
import { reportUnexpectedError } from './report-unexpected-error';

const ShortText = Schema.Trim.check(Schema.isMinLength(1), Schema.isMaxLength(255));
const ClockTime = Schema.String.check(Schema.isPattern(/^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/));
const NonNegativeInteger = Schema.String.check(Schema.isPattern(/^\d+$/))
  .pipe(Schema.decodeTo(Schema.NumberFromString))
  .check(Schema.isInt(), Schema.isLessThanOrEqualTo(2_147_483_647));

const EventInput = Schema.Struct({
  name: ShortText,
  date: CalendarDate,
  start_work_time: ClockTime,
  end_work_time: ClockTime,
  start_event_time: ClockTime,
  end_event_time: ClockTime,
  locations: ShortText,
  responsible: Schema.String.check(Schema.isUUID()),
  type: NonNegativeInteger.check(Schema.makeFilter((type) => event_types.includes(type))),
  sought_workers: NonNegativeInteger,
  payment: NonNegativeInteger,
  notes: Schema.String,
});
type EventInput = typeof EventInput.Type;

export type EventEditorState = {
  message?: string;
  errors?: Partial<Record<keyof EventInput, string>>;
};

const decodeEventInput = Schema.decodeUnknownEffect(EventInput, { errors: 'all' });
const formatIssues = SchemaIssue.makeFormatterStandardSchemaV1();
const fieldMessages = {
  name: 'Ange ett eventnamn med högst 255 tecken.',
  date: 'Ange ett giltigt datum.',
  start_work_time: 'Ange en giltig starttid för arbetet.',
  end_work_time: 'Ange en giltig sluttid för arbetet.',
  start_event_time: 'Ange en giltig starttid för eventet.',
  end_event_time: 'Ange en giltig sluttid för eventet.',
  locations: 'Ange lokaler med högst 255 tecken.',
  responsible: 'Välj en ansvarig användare.',
  type: 'Välj en giltig eventtyp.',
  sought_workers: 'Ange antal arbetare som ett giltigt heltal större än eller lika med noll.',
  payment: 'Ange lön som ett giltigt heltal större än eller lika med noll.',
  notes: 'Ange anteckningar som text.',
} satisfies Record<keyof EventInput, string>;

class EventWriteFailed extends Data.TaggedError('EventWriteFailed')<{ cause: unknown }> {}
class EventWriteRejected extends Data.TaggedError('EventWriteRejected') {}

function isEventField(field: unknown): field is keyof EventInput {
  return typeof field === 'string' && Object.hasOwn(EventInput.fields, field);
}

type EditorSession = { userId: string; version: number };

function writeEvent(event: EventInput, { userId, version }: EditorSession, id?: string) {
  const payment = eventTypeIsPaid(event.type) ? event.payment : 0;
  // Check the saved admin permission in the write itself, even for an older session.
  if (id === undefined) {
    return sql<{ id: string }>`
      INSERT INTO events (name, date, start_work_time, end_work_time, start_event_time, end_event_time, locations, responsible, type, sought_workers, payment, notes)
      SELECT ${event.name}, ${event.date}::date, ${event.start_work_time}, ${event.end_work_time},
        ${event.start_event_time}, ${event.end_event_time}, ${event.locations}, ${event.responsible}::uuid,
        ${event.type}::integer, ${event.sought_workers}::integer, ${payment}::integer, ${event.notes}
      WHERE EXISTS (
        SELECT 1 FROM users WHERE id = ${userId} AND is_admin AND session_version = ${version}
      )
      RETURNING id
    `;
  }

  return sql<{ id: string }>`
    UPDATE events SET
      name = ${event.name}, date = ${event.date}, start_work_time = ${event.start_work_time},
      end_work_time = ${event.end_work_time}, start_event_time = ${event.start_event_time},
      end_event_time = ${event.end_event_time}, locations = ${event.locations},
      responsible = ${event.responsible}, type = ${event.type}, sought_workers = ${event.sought_workers},
      payment = ${payment}, notes = ${event.notes}
    WHERE id = ${id} AND EXISTS (
      SELECT 1 FROM users WHERE id = ${userId} AND is_admin AND session_version = ${version}
    )
    RETURNING id
  `;
}

const persistEvent = Effect.fn('persistEvent')(function* (
  formData: FormData,
  editor: EditorSession,
  id?: string,
) {
  const fields = Object.fromEntries(
    Object.keys(EventInput.fields).map((field) => [field, formData.get(field)]),
  );
  const input = yield* decodeEventInput(fields);
  const result = yield* Effect.tryPromise({
    try: () => writeEvent(input, editor, id),
    catch: (cause) => new EventWriteFailed({ cause }),
  });
  if (!result.rows[0]) return yield* new EventWriteRejected();
});

export async function saveEvent(formData: FormData, id?: string): Promise<EventEditorState> {
  const session = await auth();
  if (!session?.user?.id) redirect('/dashboard');

  const result = await Effect.runPromise(
    persistEvent(
      formData,
      { userId: session.user.id, version: session.sessionVersion ?? 0 },
      id,
    ).pipe(Effect.result),
  );
  if (Result.isSuccess(result)) {
    revalidatePath('/dashboard/admin/events');
    redirect('/dashboard/admin/events');
  }

  const { failure } = result;
  switch (failure._tag) {
    case 'SchemaError': {
      const errors: NonNullable<EventEditorState['errors']> = {};
      for (const { path } of formatIssues(failure.issue).issues) {
        const field = path?.[0];
        if (isEventField(field)) errors[field] = fieldMessages[field];
      }
      return { message: 'Kontrollera uppgifterna och försök igen.', errors };
    }
    case 'EventWriteRejected':
      return {
        message:
          'Eventet kunde inte sparas. Kontrollera din behörighet och att eventet finns kvar.',
      };
    case 'EventWriteFailed':
      reportUnexpectedError(failure);
      return { message: 'Eventet kunde inte sparas just nu. Försök igen.' };
  }
}
