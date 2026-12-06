'use server';

import { auth } from '@/auth';
import { sql } from '@vercel/postgres';
import { Schema } from 'effect';
import { revalidatePath } from 'next/cache';
import {
  EVENT_CLOCK,
  EVENT_TIME_ZONE,
  WORKER_CANCELLATION_HOURS,
} from './event-registration-policy';

const decodeId = Schema.decodeUnknownOption(Schema.String.check(Schema.isUUID()));

function refreshRoster(eventId: string) {
  revalidatePath(`/dashboard/events/${eventId}/see`);
  revalidatePath(`/dashboard/admin/events/${eventId}/edit`);
  revalidatePath('/dashboard/schedule');
}

export async function joinEvent(eventId: string) {
  const actor = (await auth())?.user.id;
  if (!actor || decodeId(eventId)._tag === 'None') return false;

  try {
    const updated = await sql`
      WITH locked AS MATERIALIZED (
        SELECT e.id, COALESCE(e.sought_workers, 0) AS capacity,
          array_remove(COALESCE(e.workers, '{}'), NULL::uuid) AS workers,
          array_remove(COALESCE(e.reserves, '{}'), NULL::uuid) AS reserves,
          CASE WHEN trim(e.start_work_time) ~ ${EVENT_CLOCK.source}
            THEN (e.date + trim(e.start_work_time)::time) AT TIME ZONE ${EVENT_TIME_ZONE}
          END AS starts_at
        FROM events e
        WHERE e.id = ${eventId}
          AND EXISTS (
            SELECT 1 FROM users a WHERE a.id = ${actor} AND a.role <> ''
              AND (e.type IS DISTINCT FROM 3 OR a.role IN ('Marskalk', 'WraQ'))
          )
        FOR NO KEY UPDATE OF e
      )
      UPDATE events e SET
        workers = CASE WHEN cardinality(l.workers) < l.capacity THEN array_append(l.workers, ${actor}::uuid) ELSE l.workers END,
        reserves = CASE WHEN cardinality(l.workers) >= l.capacity THEN array_append(l.reserves, ${actor}::uuid) ELSE l.reserves END
      FROM locked l
      WHERE e.id = l.id AND l.starts_at > clock_timestamp()
        AND NOT (${actor}::uuid = ANY(l.workers) OR ${actor}::uuid = ANY(l.reserves))
      RETURNING e.id
    `;
    refreshRoster(eventId);
    return Boolean(updated.rows[0]);
  } catch (error) {
    console.error('Event sign-up failed:', error);
    return false;
  }
}

async function removeRegistration(eventId: string, userId: string | undefined, asAdmin: boolean) {
  const actor = (await auth())?.user.id;
  const member = asAdmin ? userId : actor;
  if (!actor || decodeId(eventId)._tag === 'None' || !member || decodeId(member)._tag === 'None') {
    return false;
  }

  try {
    const updated = await sql`
      WITH locked AS MATERIALIZED (
        SELECT e.id, COALESCE(e.sought_workers, 0) AS capacity,
          array_remove(COALESCE(e.workers, '{}'), NULL::uuid) AS workers,
          array_remove(COALESCE(e.reserves, '{}'), NULL::uuid) AS reserves,
          CASE WHEN trim(e.start_work_time) ~ ${EVENT_CLOCK.source}
            THEN (e.date + trim(e.start_work_time)::time) AT TIME ZONE ${EVENT_TIME_ZONE}
          END AS starts_at
        FROM events e
        WHERE e.id = ${eventId}
          AND EXISTS (
            SELECT 1 FROM users a WHERE a.id = ${actor}
              AND CASE WHEN ${asAdmin}::boolean THEN a.admin COLLATE "C" = 'Yes' ELSE
                a.role <> '' AND (e.type IS DISTINCT FROM 3 OR a.role IN ('Marskalk', 'WraQ'))
              END
          )
        FOR NO KEY UPDATE OF e
      ), remaining AS (
        SELECT id, capacity, ${member}::uuid = ANY(workers) AS left_worker,
          array_remove(workers, ${member}::uuid) AS workers,
          array_remove(reserves, ${member}::uuid) AS reserves
        FROM locked
        WHERE (${member}::uuid = ANY(workers) OR ${member}::uuid = ANY(reserves))
          AND (${asAdmin}::boolean OR ${member}::uuid = ANY(reserves)
            OR cardinality(reserves) > 0
            OR starts_at > clock_timestamp() + ${WORKER_CANCELLATION_HOURS}::integer * INTERVAL '1 hour')
      ), next_roster AS (
        SELECT r.*, (
          SELECT candidate.id
          FROM unnest(r.reserves) WITH ORDINALITY AS candidate(id, position)
          JOIN users u ON u.id = candidate.id
          WHERE NOT (candidate.id = ANY(r.workers))
          ORDER BY candidate.position LIMIT 1
        ) AS promotion
        FROM remaining r
        WHERE r.left_worker AND cardinality(r.workers) < r.capacity
      )
      UPDATE events e SET
        workers = CASE WHEN n.promotion IS NOT NULL THEN array_append(r.workers, n.promotion) ELSE r.workers END,
        reserves = CASE WHEN n.promotion IS NOT NULL THEN array_remove(r.reserves, n.promotion) ELSE r.reserves END
      FROM remaining r LEFT JOIN next_roster n ON n.id = r.id
      WHERE e.id = r.id
      RETURNING e.id
    `;
    refreshRoster(eventId);
    return Boolean(updated.rows[0]);
  } catch (error) {
    console.error('Event registration removal failed:', error);
    return false;
  }
}

export async function leaveEvent(eventId: string) {
  return removeRegistration(eventId, undefined, false);
}

export async function removeEventMember(eventId: string, userId: string) {
  return removeRegistration(eventId, userId, true);
}
