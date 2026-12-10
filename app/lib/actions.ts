'use server';

import { and, eq, exists, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { randomUUID } from 'node:crypto';
import { getDb, runQuery } from './db';
import { events, items, picklist_items, settings, time_reports, users } from './db-schema';
import { z } from 'zod';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { auth, signIn } from '@/auth';
import { AuthError } from 'next-auth';
import bcrypt from 'bcrypt';
import { getGCSClient } from './gcs';
import sharp from 'sharp';
import { canViewEvent } from './event-visibility';
import { fetchEventById } from './data';
import { canReportEvent } from './event-time';
import { saveEvent, type EventEditorState } from './event-editor';
import { refundStreck, updateBalance as adjustBalance } from './accounting-actions';
import { reportUnexpectedError } from './report-unexpected-error';

const bucketName = process.env.GCS_BUCKET_NAME!;
const storage = getGCSClient().bucket(bucketName);

async function requireAdmin() {
  const session = await auth();
  if (!session?.user.isAdmin) redirect('/dashboard');
  return session;
}

async function uploadToGCS(file: File, filename: string): Promise<string> {
  const buffer = Buffer.from(await file.arrayBuffer());
  const fileRef = storage.file(filename);

  const pngBuffer = await sharp(buffer).png().toBuffer();

  await fileRef.save(pngBuffer, {
    resumable: false,
    public: true,
    metadata: { contentType: 'image/png' },
  });

  return `https://storage.googleapis.com/${bucketName}/${filename}`;
}

async function uploadProfileImage(
  entry: FormDataEntryValue | null,
  kind: 'nice' | 'chaotic',
  id: string,
) {
  if (!(entry instanceof File) || entry.size === 0) return null;

  // A new object URL bypasses cached copies and keeps the previous photo available until saved.
  return uploadToGCS(entry, `users/${kind}-${id}-${randomUUID()}.png`);
}

export type UserState = {
  errors?: {
    id?: string[];
    name?: string[];
    email?: string[];
    balance?: string[];
    password?: string[];
    isAdmin?: string[];
    role?: string[];
    image_nice?: string[];
    image_chaotic?: string[];
    priority?: string[];
    food_pref?: string[];
  };
  message?: string | null;
  saved?: true;
};

const UserFormSchema = z.object({
  id: z.string(),
  name: z.string(),
  email: z.string(),
  balance: z.coerce.number({
    error: (issue) =>
      issue.input === undefined ? 'balance is required' : 'balance must be a number',
  }),
  password: z.string(),
  role: z.string(),
  isAdmin: z.enum(['true', 'false']).transform((value) => value === 'true'),
  likes: z.string(),
  dislikes: z.string(),
  title: z.string(),
  nickname: z.string(),
  priority: z.coerce.number(),
  food_pref: z.string(),
});

const TimeReportSchema = z.object({
  start_time: z.string(),
  end_time: z.string(),
});

const ItemFormSchema = z.object({
  name: z.string(),
  price: z.coerce.number(),
  price_l2: z.coerce.number(),
  type: z.coerce.number(),
});

const PicklistItemFormSchema = z.object({
  item_id: z.coerce.number(),
  count: z.coerce.number(),
});

const CreateUser = UserFormSchema.omit({
  id: true,
  likes: true,
  dislikes: true,
  priority: true,
  food_pref: true,
});
export async function createUser(prevState: UserState, formData: FormData) {
  const { user: actor } = await requireAdmin();
  const validatedFields = CreateUser.safeParse({
    name: formData.get('name'),
    email: formData.get('email'),
    balance: formData.get('balance'),
    password: formData.get('password'),
    role: formData.get('role'),
    isAdmin: formData.get('isAdmin'),
    title: formData.get('title'),
    nickname: formData.get('nickname'),
  });

  if (!validatedFields.success) {
    return {
      errors: z.flattenError(validatedFields.error).fieldErrors,
      message: 'Missing Fields. Failed to Create Invoice',
    };
  }

  // Prepare Data for insertion into the database
  var { name, email, balance, password, role, isAdmin, title, nickname } = validatedFields.data;
  email = email.toLocaleLowerCase();
  const hashedPassword = await bcrypt.hash(password, 10);

  try {
    const created = await runQuery(() =>
      getDb().execute(sql`
      INSERT INTO users (name, email, password, balance, role, is_admin, title, nickname, priority)
      SELECT ${name}, ${email}, ${hashedPassword}, ${balance}::integer, ${role}, ${isAdmin}::boolean, ${title}, ${nickname}, 10
      WHERE EXISTS (
        SELECT 1 FROM users a WHERE a.id = ${actor.id} AND a.is_admin
      )
      RETURNING id
    `),
    );
    if (!created.rows[0]) {
      return { message: 'Användaren kunde inte skapas. Kontrollera din behörighet.' };
    }
  } catch (error) {
    reportUnexpectedError(error);
    return {
      message: 'Database failed to create user',
    };
  }

  revalidatePath('/dashboard/admin/users');
  redirect('/dashboard/admin/users');
}

export async function createEvent(_: EventEditorState, formData: FormData) {
  return saveEvent(formData);
}

export async function createOrUpdateTimeReport(
  create: boolean,
  event_id: string,
  _: any,
  formData: FormData,
) {
  const session = await auth();
  if (!session) redirect('/login');
  const user_id = session.user.id;

  const event = await fetchEventById(event_id);
  if (!event || !canReportEvent(event, user_id)) redirect('/dashboard/schedule');

  const validatedFields = TimeReportSchema.safeParse({
    start_time: formData.get('start_time'),
    end_time: formData.get('end_time'),
  });

  if (!validatedFields.success) {
    return {
      errors: z.flattenError(validatedFields.error).fieldErrors,
      message: 'Missing Fields. Failed to update time report',
    };
  }

  const times = validatedFields.data;
  try {
    if (create) {
      await runQuery(() =>
        getDb()
          .insert(time_reports)
          .values({ event_id, user_id, ...times }),
      );
    } else {
      await runQuery(() =>
        getDb()
          .update(time_reports)
          .set(times)
          .where(and(eq(time_reports.event_id, event_id), eq(time_reports.user_id, user_id))),
      );
    }
  } catch (error) {
    reportUnexpectedError(error);
    return { message: 'Database failed to update time report' };
  }

  revalidatePath(`/dashboard/events/${event_id}/report/${user_id}`);
  redirect(`/dashboard/events/${event_id}/report/${user_id}`);
}

export async function createOrUpdateItem(id: number | null, _: any, formData: FormData) {
  await requireAdmin();
  const validatedFields = ItemFormSchema.safeParse({
    name: formData.get('name'),
    price: formData.get('price'),
    price_l2: formData.get('price_l2'),
    type: formData.get('type'),
  });

  if (!validatedFields.success) {
    return {
      errors: z.flattenError(validatedFields.error).fieldErrors,
      message: 'Missing Fields. Failed to update Item',
    };
  }

  const item = validatedFields.data;
  try {
    if (id) {
      await runQuery(() => getDb().update(items).set(item).where(eq(items.id, id)));
    } else {
      await runQuery(() => getDb().insert(items).values(item));
    }
  } catch (error) {
    reportUnexpectedError(error);
    return {
      message: 'Database failed to update item',
    };
  }

  revalidatePath('/dashboard/admin/items');
  redirect('/dashboard/admin/items');
}

export async function createPicklistItem(event_id: string, _: any, formData: FormData) {
  await requireAdmin();
  const validatedFields = PicklistItemFormSchema.safeParse({
    item_id: formData.get('item_id'),
    count: formData.get('count'),
  });

  if (!validatedFields.success) {
    return {
      errors: z.flattenError(validatedFields.error).fieldErrors,
      message: 'Missing Fields. Failed to create picklist item',
    };
  }

  try {
    await runQuery(() =>
      getDb()
        .insert(picklist_items)
        .values({ event_id, ...validatedFields.data }),
    );
  } catch (error) {
    reportUnexpectedError(error);
    return { message: 'Database failed to create picklist item' };
  }

  revalidatePath(`/dashboard/admin/events/${event_id}/picklist`);
  redirect(`/dashboard/admin/events/${event_id}/picklist`);
}

export async function updatePicklistItem(
  event_id: string,
  item_id: number,
  _: any,
  formData: FormData,
) {
  await requireAdmin();
  const validatedFields = PicklistItemFormSchema.omit({ item_id: true }).safeParse({
    count: formData.get('count'),
  });

  if (!validatedFields.success) {
    return {
      errors: z.flattenError(validatedFields.error).fieldErrors,
      message: 'Missing Fields. Failed to update picklist item',
    };
  }

  try {
    await runQuery(() =>
      getDb()
        .update(picklist_items)
        .set(validatedFields.data)
        .where(and(eq(picklist_items.event_id, event_id), eq(picklist_items.item_id, item_id))),
    );
  } catch (error) {
    reportUnexpectedError(error);
    return { message: 'Database failed to update picklist item' };
  }

  revalidatePath(`/dashboard/admin/events/${event_id}/picklist`);
  redirect(`/dashboard/admin/events/${event_id}/picklist`);
}

const UpdateUser = UserFormSchema.omit({ id: true, balance: true, likes: true, dislikes: true });

export async function updateUser(id: string, _: UserState, formData: FormData) {
  const { user: actor } = await requireAdmin();
  const validatedFields = UpdateUser.safeParse({
    name: formData.get('name'),
    email: formData.get('email'),
    password: formData.get('password'),
    role: formData.get('role'),
    isAdmin: formData.get('isAdmin'),
    nickname: formData.get('nickname'),
    title: formData.get('title'),
    priority: formData.get('priority'),
    food_pref: formData.get('food_pref'),
  });

  if (!validatedFields.success) {
    return {
      errors: z.flattenError(validatedFields.error).fieldErrors,
      message: 'Missing Fields. Failed to update user.',
    };
  }

  const { name, email, password, role, isAdmin, nickname, title, priority, food_pref } =
    validatedFields.data;
  try {
    const passwordHash = password.length >= 6 ? await bcrypt.hash(password, 10) : undefined;
    const updated = await runQuery(() => {
      const db = getDb();
      const admin = alias(users, 'admin');
      return db
        .update(users)
        .set({
          name,
          email: email.toLowerCase(),
          password: passwordHash,
          role,
          is_admin: isAdmin,
          nickname,
          title,
          priority: priority || 10,
          food_pref,
        })
        .where(
          and(
            eq(users.id, id),
            exists(
              db
                .select({ id: admin.id })
                .from(admin)
                .where(and(eq(admin.id, actor.id), admin.is_admin)),
            ),
          ),
        )
        .returning({ id: users.id });
    });
    if (!updated[0]) {
      return { message: 'Användaren kunde inte sparas. Kontrollera din behörighet.' };
    }
  } catch (error) {
    reportUnexpectedError(error);
    return { message: 'Database Error: Failed to Update User' };
  }

  revalidatePath('/dashboard/admin/users');
  redirect('/dashboard/admin/users');
}

const UpdateProfile = UserFormSchema.omit({
  id: true,
  balance: true,
  role: true,
  isAdmin: true,
  title: true,
  priority: true,
});
export async function updateProfile(prevState: UserState, formData: FormData) {
  const session = await auth();
  if (!session) redirect('/login');
  const { id } = session.user;

  const validatedFields = UpdateProfile.safeParse({
    name: formData.get('name'),
    email: formData.get('email'),
    password: formData.get('password'),
    likes: formData.get('likes'),
    dislikes: formData.get('dislikes'),
    nickname: formData.get('nickname'),
    food_pref: formData.get('food_pref'),
  });

  if (!validatedFields.success) {
    return {
      errors: z.flattenError(validatedFields.error).fieldErrors,
      message: 'Kontrollera profiluppgifterna och försök igen.',
    };
  }

  var { name, email, password, likes, dislikes, nickname, food_pref } = validatedFields.data;
  email = email.toLowerCase();

  let niceUrl;
  let chaoticUrl;
  try {
    niceUrl = await uploadProfileImage(formData.get('image_nice'), 'nice', id);
    chaoticUrl = await uploadProfileImage(formData.get('image_chaotic'), 'chaotic', id);
  } catch (error) {
    reportUnexpectedError(error);
    return { message: 'Profilbilden kunde inte laddas upp. Försök igen.' };
  }

  const passwordHash = password.length >= 6 ? await bcrypt.hash(password, 10) : undefined;
  let updated = false;
  try {
    const rows = await runQuery(() =>
      getDb()
        .update(users)
        .set({
          name,
          email,
          likes,
          dislikes,
          nickname,
          food_pref,
          password: passwordHash,
          image_nice_url: niceUrl ?? undefined,
          image_chaotic_url: chaoticUrl ?? undefined,
        })
        .where(eq(users.id, id))
        .returning({ id: users.id }),
    );
    updated = rows.length === 1;
  } catch (error) {
    reportUnexpectedError(error);
    return { message: 'Profilen kunde inte sparas. Försök igen.' };
  }
  if (!updated) redirect('/login');
  revalidatePath('/dashboard/profile');
  return { message: 'Profilen uppdaterades!', saved: true as const };
}

export async function updateEvent(id: string, _: EventEditorState, formData: FormData) {
  return saveEvent(formData, id);
}

export async function deleteUser(id: string) {
  await requireAdmin();
  try {
    await runQuery(() => getDb().delete(time_reports).where(eq(time_reports.user_id, id)));
    await runQuery(() => getDb().delete(users).where(eq(users.id, id)));
    revalidatePath('/dasboard/admin/users');
  } catch (error) {
    reportUnexpectedError(error);
    return {
      message: 'Database failed to delete user',
    };
  }
}

export async function deleteEvent(id: string) {
  await requireAdmin();
  try {
    await runQuery(() => getDb().delete(picklist_items).where(eq(picklist_items.event_id, id)));
    await runQuery(() => getDb().delete(time_reports).where(eq(time_reports.event_id, id)));
    await runQuery(() => getDb().delete(events).where(eq(events.id, id)));
    revalidatePath('/dasboard/admin/events');
  } catch (error) {
    reportUnexpectedError(error);
    return {
      message: 'Database failed to delete event',
    };
  }
}

export async function deleteItem(id: number) {
  await requireAdmin();
  try {
    await runQuery(() => getDb().delete(items).where(eq(items.id, id)));
    revalidatePath('/dasboard/admin/items');
  } catch (error) {
    reportUnexpectedError(error);
    return {
      message: 'Database failed to delete item',
    };
  }
}

export async function deletePicklistItem(event_id: string, item_id: number) {
  await requireAdmin();
  try {
    await runQuery(() =>
      getDb()
        .delete(picklist_items)
        .where(and(eq(picklist_items.event_id, event_id), eq(picklist_items.item_id, item_id))),
    );
    revalidatePath(`/dasboard/admin/events/${event_id}/picklist`);
  } catch (error) {
    reportUnexpectedError(error);
    return {
      message: 'Database failed to delete picklist item',
    };
  }
}

export async function authenticate(prevState: string | undefined, formData: FormData) {
  try {
    await signIn('credentials', formData);
  } catch (error) {
    if (error instanceof AuthError) {
      // TODO: handle cause
      return 'Invalid credentials.';
    }
    throw error;
  }
}

export async function AddUserToEvent(event_id: string, user_id: string) {
  const session = await auth();
  if (!session || session.user.id !== user_id) redirect('/dashboard/events');
  const [event] = await runQuery(() =>
    getDb()
      .select({ type: events.type, workers: events.workers, soughtWorkers: events.sought_workers })
      .from(events)
      .where(eq(events.id, event_id)),
  );
  if (!event || !canViewEvent(session.user.role, event.type)) redirect('/dashboard/events');

  try {
    const full = (event.workers?.length ?? 0) >= (event.soughtWorkers ?? 0);
    const roster = full ? events.reserves : events.workers;
    const appendOnce = sql`CASE
      WHEN array_position(${roster}, ${user_id}::uuid) IS NULL
      THEN array_append(${roster}, ${user_id}::uuid)
      ELSE ${roster}
    END`;
    await runQuery(() =>
      getDb()
        .update(events)
        .set(full ? { reserves: appendOnce } : { workers: appendOnce })
        .where(eq(events.id, event_id)),
    );
  } catch (error) {
    throw new Error('Failed adding user to event', { cause: error });
  }
  revalidatePath(`dashboard/events/${event_id}/see`);
}

async function removeUserFromRoster(eventId: string, userId: string) {
  const [event] = await runQuery(() =>
    getDb()
      .select({ workers: events.workers, reserves: events.reserves })
      .from(events)
      .where(eq(events.id, eventId)),
  );
  if (!event) throw new Error('Event not found');

  const workers = event.workers ?? [];
  const reserves = event.reserves ?? [];
  await runQuery(() =>
    getDb()
      .update(events)
      .set({
        workers: sql`array_remove(${events.workers}, ${userId}::uuid)`,
        reserves: sql`array_remove(${events.reserves}, ${userId}::uuid)`,
      })
      .where(eq(events.id, eventId)),
  );

  if (workers.includes(userId) && !reserves.includes(userId) && reserves.length > 0) {
    const nextReserve = reserves[0];
    await runQuery(() =>
      getDb()
        .update(events)
        .set({
          workers: sql`array_append(${events.workers}, ${nextReserve}::uuid)`,
          reserves: sql`array_remove(${events.reserves}, ${nextReserve}::uuid)`,
        })
        .where(eq(events.id, eventId)),
    );
  }
}

export async function RemoveUserFromEvent(event_id: string, user_id: string) {
  const session = await auth();
  if (!session || session.user.id !== user_id) redirect('/dashboard/events');
  try {
    await removeUserFromRoster(event_id, user_id);
    revalidatePath(`/dashboard/events/${event_id}/see`);
  } catch (error) {
    throw new Error('Failed removing user from event', { cause: error });
  }
}

export async function AdminRemoveUserFromEvent(event_id: string, user_id: string) {
  await requireAdmin();
  try {
    await removeUserFromRoster(event_id, user_id);
    revalidatePath(`/dashboard/admin/events/${event_id}/edit`);
    return { success: true };
  } catch (error) {
    reportUnexpectedError(error);
    return { success: false, message: 'Failed to remove user from event' };
  }
}

export async function updateSetting(key: string, value: string) {
  await requireAdmin();
  await runQuery(() => getDb().update(settings).set({ value }).where(eq(settings.key, key)));
  revalidatePath('/dashboard/admin/administration');
  redirect('/dashboard/admin/administration');
}

export async function resetStrecklistaPermanent() {
  await requireAdmin();
  //scaaaaarrryyyyy
  try {
    await runQuery(() => getDb().execute(sql`DROP TABLE IF EXISTS streck`));
    await runQuery(() => getDb().execute(sql`DROP TABLE IF EXISTS logs`));
    await runQuery(() => getDb().execute(sql`CREATE EXTENSION IF NOT EXISTS "uuid-ossp"`));

    // create the "streck" table if it doesnt exist
    await runQuery(() =>
      getDb().execute(sql`
      CREATE TABLE IF NOT EXISTS streck (
        id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
        user_id UUID NOT NULL,
        time DATE DEFAULT NOW(),
        num_streck INT,
        amount INT
      )
    `),
    );
    await runQuery(() => getDb().update(users).set({ balance: 0 }));

    await runQuery(() =>
      getDb().execute(sql`
    CREATE TABLE IF NOT EXISTS logs(
      id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
      user_id UUID NOT NULL,
      admin_id UUID NOT NULL,
      type TEXT,
      value TEXT,
      time DATE DEFAULT NOW()
    );
    `),
    );
  } catch (error) {
    reportUnexpectedError(error);
  }
}

export async function updateBalance(userId: string, _adminId: string, diff: string): Promise<void> {
  // Keep the existing signature. The accounting action reads the actor from the session.
  const result = await adjustBalance(userId, diff, randomUUID());
  if (!result.ok) throw new Error(result.message);
}

export async function removeStreck(streckId: string, userId: string): Promise<void> {
  const result = await refundStreck(streckId, userId);
  if (!result.ok) throw new Error(result.message);
}
