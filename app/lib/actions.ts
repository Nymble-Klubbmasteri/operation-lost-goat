'use server';

import { randomUUID } from 'node:crypto';
import { sql } from '@vercel/postgres';
import { z } from 'zod';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { auth, signIn, signOut } from '@/auth';
import { AuthError } from 'next-auth';
import bcrypt from 'bcrypt';
import { getGCSClient } from './gcs';
import sharp from 'sharp';
import { Streck, User } from './definitions';
import { canViewEvent } from './event-visibility';
import { fetchEventById } from './data';
import { canReportEvent } from './utils';

const bucketName = process.env.GCS_BUCKET_NAME!;
const storage = getGCSClient().bucket(bucketName);

async function requireAdmin() {
  const session = await auth();
  if (!session?.user.isAdmin) redirect('/dashboard');
  return session.user.id;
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

export type EventState = {
  errors?: {
    id?: string[];
    name?: string[];
    start_work_time?: string[];
    start_event_time?: string[];
    end_event_time?: string[];
    end_work_time?: string[];
    locations?: string[];
    responsible?: string[];
    type?: string[];
    sought_workers?: string[];
    date?: string[];
    notes?: string[];
  };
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

const EventFormSchema = z.object({
  id: z.string(),
  name: z.string(),
  start_work_time: z.string(),
  start_event_time: z.string(),
  end_work_time: z.string(),
  end_event_time: z.string(),
  locations: z.string(),
  responsible: z.string(),
  sought_workers: z.coerce.number(),
  type: z.coerce.number(),
  date: z.string(),
  notes: z.string(),
  workers: z.string().array(),
  reserves: z.string().array(),
  payment: z.coerce.number(),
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
  await requireAdmin();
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
    console.error('Errors:', z.flattenError(validatedFields.error).fieldErrors);
    return {
      errors: z.flattenError(validatedFields.error).fieldErrors,
      message: 'Missing Fields. Failed to Create Invoice',
    };
  }

  // Prepare Data for insertion into the database
  var { name, email, balance, password, role, isAdmin, title, nickname } = validatedFields.data;
  email = email.toLocaleLowerCase();
  const hashedPassword = await bcrypt.hash(password, 10);
  const admin = isAdmin ? 'Yes' : 'No';

  try {
    await sql`
      INSERT INTO users (name, email, password, balance, role, admin, title, nickname, priority)
      VALUES (${name}, ${email}, ${hashedPassword}, ${balance}, ${role}, ${admin}, ${title}, ${nickname}, 10)
    `;
  } catch (error) {
    console.error(error);
    return {
      message: 'Database failed to create user',
    };
  }

  revalidatePath('/dashboard/admin/users');
  redirect('/dashboard/admin/users');
}

const CreateEvent = EventFormSchema.omit({ id: true, workers: true, reserves: true });
export async function createEvent(prevState: EventState, formData: FormData) {
  await requireAdmin();
  const validatedFields = CreateEvent.safeParse({
    name: formData.get('name'),
    date: formData.get('date'),
    start_work_time: formData.get('start_work_time'),
    start_event_time: formData.get('start_event_time'),
    end_work_time: formData.get('end_work_time'),
    end_event_time: formData.get('end_event_time'),
    locations: formData.get('locations'),
    responsible: formData.get('responsible'),
    type: formData.get('type'),
    sought_workers: formData.get('sought_workers'),
    notes: formData.get('notes'),
    payment: formData.get('payment'),
  });

  if (!validatedFields.success) {
    console.error('Errors:', z.flattenError(validatedFields.error).fieldErrors);
    return {
      errors: z.flattenError(validatedFields.error).fieldErrors,
      message: 'Missing Fields. Failed to Create Invoice',
    };
  }

  // Prepare Data for insertion into the database
  const {
    name,
    date,
    start_work_time,
    start_event_time,
    end_work_time,
    end_event_time,
    locations,
    responsible,
    type,
    sought_workers,
    notes,
    payment,
  } = validatedFields.data;
  console.log('Create Event, date:', date);

  try {
    await sql`
      INSERT INTO events (name, date, start_work_time, start_event_time, end_work_time, end_event_time, locations, type, sought_workers, notes, responsible, payment)
      VALUES (${name}, ${date}, ${start_work_time}, ${start_event_time}, ${end_work_time}, ${end_event_time}, ${locations}, ${type}, ${sought_workers}, ${notes}, ${responsible}, ${payment})
    `;
  } catch (error) {
    console.error(error);
    return {
      message: 'Database failed to create event',
    };
  }

  revalidatePath('/dashboard/admin/events');
  redirect('/dashboard/admin/events');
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
    console.error('Errors:', z.flattenError(validatedFields.error).fieldErrors);
    return {
      errors: z.flattenError(validatedFields.error).fieldErrors,
      message: 'Missing Fields. Failed to update time report',
    };
  }

  const { start_time, end_time } = validatedFields.data;
  try {
    if (create) {
      await sql`
        INSERT INTO time_reports (event_id, user_id, start_time, end_time)
        VALUES (${event_id}, ${user_id}, ${start_time}, ${end_time})
      `;
    } else {
      await sql`
        UPDATE time_reports
        SET 
          start_time = ${start_time},
          end_time = ${end_time}
        WHERE (event_id = ${event_id}) AND (user_id = ${user_id})
      `;
    }
  } catch (error) {
    console.error(error);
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
    console.error('Errors:', z.flattenError(validatedFields.error).fieldErrors);
    return {
      errors: z.flattenError(validatedFields.error).fieldErrors,
      message: 'Missing Fields. Failed to update Item',
    };
  }

  const { name, price, price_l2, type } = validatedFields.data;
  try {
    if (id) {
      await sql`
        UPDATE items
        SET
          name = ${name},
          price = ${price},
          price_l2 = ${price_l2},
          type = ${type}
        WHERE id = ${id}
      `;
    } else {
      await sql`
        INSERT INTO items (name, price, price_l2, type)
        VALUES (${name}, ${price}, ${price_l2}, ${type})
      `;
    }
  } catch (error) {
    console.error(error);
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
    console.error('Errors:', z.flattenError(validatedFields.error).fieldErrors);
    return {
      errors: z.flattenError(validatedFields.error).fieldErrors,
      message: 'Missing Fields. Failed to create picklist item',
    };
  }

  const { item_id, count } = validatedFields.data;

  try {
    await sql`
      INSERT INTO picklist_items (event_id, item_id, count)
      VALUES (${event_id}, ${item_id}, ${count})
    `;
  } catch (error) {
    console.error(error);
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
    console.error('Errors:', z.flattenError(validatedFields.error).fieldErrors);
    return {
      errors: z.flattenError(validatedFields.error).fieldErrors,
      message: 'Missing Fields. Failed to update picklist item',
    };
  }

  const { count } = validatedFields.data;

  try {
    await sql`
      UPDATE picklist_items
      SET
        count = ${count}
      WHERE (event_id = ${event_id}) AND (item_id = ${item_id})
    `;
  } catch (error) {
    console.error(error);
    return { message: 'Database failed to update picklist item' };
  }

  revalidatePath(`/dashboard/admin/events/${event_id}/picklist`);
  redirect(`/dashboard/admin/events/${event_id}/picklist`);
}

const UpdateUser = UserFormSchema.omit({ id: true, likes: true, dislikes: true });
export async function updateUser(id: string, prevState: UserState, formData: FormData) {
  const admin_id = await requireAdmin();
  const validatedFields = UpdateUser.safeParse({
    name: formData.get('name'),
    email: formData.get('email'),
    balance: formData.get('balance'),
    password: formData.get('password'),
    role: formData.get('role'),
    isAdmin: formData.get('isAdmin'),
    nickname: formData.get('nickname'),
    title: formData.get('title'),
    priority: formData.get('priority'),
    food_pref: formData.get('food_pref'),
  });

  if (!validatedFields.success) {
    console.error('Errors:', z.flattenError(validatedFields.error).fieldErrors);
    console.error('Balance type: ', typeof formData.get('balance'));
    return {
      errors: z.flattenError(validatedFields.error).fieldErrors,
      message: 'Missing Fields. Failed to update user.',
    };
  }

  var { name, email, balance, password, role, isAdmin, nickname, title, priority, food_pref } =
    validatedFields.data;
  email = email.toLowerCase();
  const admin = isAdmin ? 'Yes' : 'No';
  if (priority) {
  } else {
    priority = 10;
  }

  // try {
  //   let r = await sql`
  //   ALTER TABLE users
  //   ADD food_pref TEXT
  //   `;
  //   console.log("add users: ", r);

  //   let r2 = await sql`
  //     SELECT
  //       *
  //     FROM
  //       users
  //     WHERE
  //       name ILIKE "David Schalin"
  //   `;
  //   console.log("r2: ", r2.rows[0]);
  // } catch (error) {
  //   console.error("ERROR: ", error);
  // }

  // Log balance updates:
  try {
    let res;

    // Run ONCE
    // res = await sql`
    // DROP TABLE IF EXISTS logs
    // `;
    // await sql`CREATE EXTENSION IF NOT EXISTS "uuid-ossp"`;

    // res = await sql`
    // CREATE TABLE IF NOT EXISTS logs(
    //   id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
    //   user_id UUID NOT NULL,
    //   type TEXT,
    //   value TEXT,
    //   time DATE DEFAULT NOW(),
    //   admin_id UUID NOT NULL
    // );
    // `;

    // Actual code:
    res = await sql<User>`
    SELECT *
    FROM users
    WHERE id = ${id}
    `;
    if ((res.rows[0].balance as unknown as number) != balance) {
      const diff = balance - (res.rows[0].balance as unknown as number);

      await sql`
      INSERT INTO logs(
        user_id,
        type,
        value,
        admin_id
      )
      VALUES(
        ${id},
        'balance_change',
        ${diff},
        ${admin_id}
      )
      `;
    }
  } catch (error) {
    console.error('Error fetching user balance for accounting purposes:', error);
  }

  if (password.length >= 6) {
    const hashedPassword = await bcrypt.hash(password, 10);
    try {
      await sql`
        UPDATE users
        SET name = ${name}, email = ${email}, balance = ${balance}, password = ${hashedPassword}, role = ${role}, admin = ${admin}, nickname = ${nickname}, title = ${title}, priority = ${priority}, food_pref = ${food_pref}
        WHERE id = ${id} 
      `;
    } catch (error) {
      console.error('Update user error 1: ', error);
      return { message: 'Database Error: Failed to Update User' };
    }
  } else {
    try {
      await sql`
        UPDATE users
        SET name = ${name}, email = ${email}, balance = ${balance}, role = ${role}, admin = ${admin}, nickname = ${nickname}, title = ${title}, priority = ${priority}, food_pref = ${food_pref}
        WHERE id = ${id}
      `;
    } catch (error) {
      console.error('Update user error 2: ', error);
      return { message: 'Database Error: Failed to Update User' };
    }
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
    console.error('Validated fields error:', z.flattenError(validatedFields.error).fieldErrors);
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
    console.error('Profile image upload failed:', error);
    return { message: 'Profilbilden kunde inte laddas upp. Försök igen.' };
  }

  const hashedPassword = password.length >= 6 ? await bcrypt.hash(password, 10) : null;
  let updated = false;
  try {
    const result = await sql`
      UPDATE users
      SET
        name = ${name},
        email = ${email},
        likes = ${likes},
        dislikes = ${dislikes},
        nickname = ${nickname},
        food_pref = ${food_pref},
        password = COALESCE(${hashedPassword}::text, password),
        image_nice_url = COALESCE(${niceUrl}::text, image_nice_url),
        image_chaotic_url = COALESCE(${chaoticUrl}::text, image_chaotic_url)
      WHERE id = ${id} AND session_version = ${session.sessionVersion ?? 0}
      RETURNING id
    `;
    updated = result.rowCount === 1;
  } catch (error) {
    console.error('Error:', error);
    return { message: 'Profilen kunde inte sparas. Försök igen.' };
  }
  if (!updated) redirect('/login');
  if (hashedPassword) await signOut({ redirectTo: '/login' });
  revalidatePath('/dashboard/profile');
  return { message: 'Profilen uppdaterades!', saved: true as const };
}

const UpdateEvent = EventFormSchema.omit({ id: true, workers: true, reserves: true });
export async function updateEvent(id: string, prevState: EventState, formData: FormData) {
  await requireAdmin();
  const validatedFields = UpdateEvent.safeParse({
    name: formData.get('name'),
    date: formData.get('date'),
    start_work_time: formData.get('start_work_time'),
    start_event_time: formData.get('start_event_time'),
    end_work_time: formData.get('end_work_time'),
    end_event_time: formData.get('end_event_time'),
    locations: formData.get('locations'),
    type: formData.get('type'),
    sought_workers: formData.get('sought_workers'),
    responsible: formData.get('responsible'),
    notes: formData.get('notes'),
    payment: formData.get('payment'),
  });

  if (!validatedFields.success) {
    console.error('Errors:', z.flattenError(validatedFields.error).fieldErrors);
    return {
      errors: z.flattenError(validatedFields.error).fieldErrors,
      message: 'Missing Fields. Failed to update event.',
    };
  }

  const {
    name,
    date,
    start_work_time,
    start_event_time,
    end_work_time,
    end_event_time,
    locations,
    responsible,
    type,
    sought_workers,
    notes,
    payment,
  } = validatedFields.data;
  try {
    await sql`
      UPDATE events
      SET 
        name = ${name},
        start_work_time = ${start_work_time},
        start_event_time = ${start_event_time},
        end_event_time = ${end_event_time},
        end_work_time = ${end_work_time},
        locations = ${locations},
        responsible = ${responsible},
        type = ${type},
        sought_workers = ${sought_workers},
        date = ${date},
        notes = ${notes},
        payment = ${payment}
      WHERE id = ${id} 
    `;
  } catch (error) {
    console.error('Updating event failed:', error);
    return { message: 'Database Error: Failed to Update Event' };
  }

  revalidatePath('/dashboard/admin/events');
  redirect('/dashboard/admin/events');
}

export async function deleteUser(id: string) {
  await requireAdmin();
  try {
    await sql`DELETE FROM time_reports WHERE user_id = ${id}`;
    await sql`DELETE FROM users WHERE id = ${id}`;
    revalidatePath('/dasboard/admin/users');
  } catch (error) {
    return {
      message: 'Database failed to delete user',
    };
  }
}

export async function deleteEvent(id: string) {
  await requireAdmin();
  try {
    await sql`DELETE FROM picklist_items WHERE event_id = ${id}`;
    await sql`DELETE FROM time_reports WHERE event_id = ${id}`;
    await sql`DELETE FROM events WHERE id = ${id}`;
    revalidatePath('/dasboard/admin/events');
  } catch (error) {
    return {
      message: 'Database failed to delete event',
    };
  }
}

export async function deleteItem(id: number) {
  await requireAdmin();
  try {
    await sql`DELETE FROM items WHERE id = ${id}`;
    revalidatePath('/dasboard/admin/items');
  } catch (error) {
    return {
      message: 'Database failed to delete item',
    };
  }
}

export async function deletePicklistItem(event_id: string, item_id: number) {
  await requireAdmin();
  try {
    await sql`DELETE FROM picklist_items WHERE event_id = ${event_id} AND item_id = ${item_id}`;
    revalidatePath(`/dasboard/admin/events/${event_id}/picklist`);
  } catch (error) {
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
  const { rows } = await sql<{ type: number; workers: string[]; sought_workers: number }>`
    SELECT type, workers, sought_workers FROM events WHERE id = ${event_id}
  `;
  const event = rows[0];
  if (!event || !canViewEvent(session.user.role, event.type)) redirect('/dashboard/events');

  try {
    if (event.workers.length >= event.sought_workers) {
      await sql`
        UPDATE events
        SET reserves = 
          CASE 
            WHEN array_position(reserves, ${user_id}::uuid) IS NULL 
            THEN array_append(reserves, ${user_id}::uuid) 
            ELSE reserves 
          END
        WHERE id = ${event_id}::uuid;
      `;
    } else {
      await sql`
        UPDATE events
        SET workers = 
          CASE 
            WHEN array_position(workers, ${user_id}::uuid) IS NULL 
            THEN array_append(workers, ${user_id}::uuid) 
            ELSE workers 
          END
        WHERE id = ${event_id}::uuid;
      `;
    }
  } catch (error) {
    console.error('Error adding user to event:', error);
    throw new Error('Failed adding user to event');
  }
  revalidatePath(`dashboard/events/${event_id}/see`);
}

export async function RemoveUserFromEvent(event_id: string, user_id: string) {
  const session = await auth();
  if (!session || session.user.id !== user_id) redirect('/dashboard/events');
  try {
    // Step 1: Fetch current workers and reserves
    const result = await sql<{
      workers: string[];
      reserves: string[];
    }>`SELECT workers, reserves FROM events WHERE id = ${event_id}::uuid`;

    const { workers, reserves } = result.rows[0];

    const wasInWorkers = workers.includes(user_id);
    const wasInReserves = reserves.includes(user_id);

    // Step 2: Remove user from both arrays
    await sql`
      UPDATE events
      SET workers = array_remove(workers, ${user_id}::uuid),
          reserves = array_remove(reserves, ${user_id}::uuid)
      WHERE id = ${event_id}::uuid
    `;

    // Step 3: Promote a reserve if user was removed from workers only
    if (wasInWorkers && !wasInReserves && reserves.length > 0) {
      const promotedUser = reserves[0];
      await sql`
        UPDATE events
        SET workers = array_append(workers, ${promotedUser}::uuid),
            reserves = array_remove(reserves, ${promotedUser}::uuid)
        WHERE id = ${event_id}::uuid
      `;
    }

    revalidatePath(`/dashboard/events/${event_id}/see`);
  } catch (error) {
    console.error('Error removing user from event:', error);
    throw new Error('Failed removing user from event');
  }
}

export async function AdminRemoveUserFromEvent(event_id: string, user_id: string) {
  await requireAdmin();
  try {
    // Step 1: Fetch current workers and reserves
    const result = await sql<{
      workers: string[];
      reserves: string[];
    }>`SELECT workers, reserves FROM events WHERE id = ${event_id}::uuid`;

    const { workers, reserves } = result.rows[0];

    const wasInWorkers = workers.includes(user_id);
    const wasInReserves = reserves.includes(user_id);

    // Step 2: Remove user from both arrays if present
    await sql`
      UPDATE events
      SET workers = array_remove(workers, ${user_id}::uuid),
          reserves = array_remove(reserves, ${user_id}::uuid)
      WHERE id = ${event_id}::uuid
    `;

    // Step 3: Promote first user from reserves if user was removed from workers and reserves still has users
    if (wasInWorkers && !wasInReserves && reserves.length > 0) {
      const promotedUser = reserves[0];
      await sql`
        UPDATE events
        SET workers = array_append(workers, ${promotedUser}::uuid),
            reserves = array_remove(reserves, ${promotedUser}::uuid)
        WHERE id = ${event_id}::uuid
      `;
    }

    revalidatePath(`/dashboard/admin/events/${event_id}/edit`);
    return { success: true };
  } catch (error) {
    console.error('Error removing user from event:', error);
    return { success: false, message: 'Failed to remove user from event' };
  }
}

export async function updateSetting(key: string, value: string) {
  await requireAdmin();
  await sql`
    UPDATE settings
    SET value = ${value}
    WHERE key = ${key}
  `;
  revalidatePath('/dashboard/admin/administration');
  redirect('/dashboard/admin/administration');
}

export async function resetStrecklistaPermanent() {
  await requireAdmin();
  //scaaaaarrryyyyy
  try {
    await sql`DROP TABLE IF EXISTS streck`;
    await sql`DROP TABLE IF EXISTS logs`;
    await sql`CREATE EXTENSION IF NOT EXISTS "uuid-ossp"`;

    // create the "streck" table if it doesnt exist
    await sql`
      CREATE TABLE IF NOT EXISTS streck (
        id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
        user_id UUID NOT NULL,
        time DATE DEFAULT NOW(),
        num_streck INT,
        amount INT
      )
    `;
    await sql`
      UPDATE users
      SET
        balance = 0
    `;

    await sql`
    CREATE TABLE IF NOT EXISTS logs(
      id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
      user_id UUID NOT NULL,
      admin_id UUID NOT NULL,
      type TEXT,
      value TEXT,
      time DATE DEFAULT NOW()
    );
    `;
  } catch (error) {
    console.error('error when reseting strecklista:', error);
  }
}

export async function updateBalance(user_id: string, diff: string) {
  const admin_id = await requireAdmin();
  try {
    let res = await sql`
      SELECT
        balance
      FROM
        users
      WHERE
        id = ${user_id}
    `;
    let old_balance = Number(res.rows[0].balance);
    let difff = Number(diff);
    let new_balance = old_balance + difff;
    await sql`
      UPDATE
        users
      SET
        balance = ${new_balance}
      WHERE
        id = ${user_id}
    `;

    await sql`
    INSERT INTO logs(
      user_id,
      type,
      value,
      admin_id
    )
    VALUES(
      ${user_id},
      'balance_change',
      ${diff},
      ${admin_id}
    )
    `;
  } catch (error) {
    console.error('Error updating balance of user with id:', user_id, 'error:', error);
  }
}

export async function removeStreck(streck_id: string, user_id: string) {
  await requireAdmin();
  try {
    let streck = await sql<Streck>`
    SELECT *
    FROM streck
    WHERE id = ${streck_id}
    `;

    const amount = streck.rows[0].amount;
    const user_id = streck.rows[0].user_id;
    await sql`
    UPDATE users
    SET balance = balance + ${amount} 
    WHERE id = ${user_id}`;

    await sql`
    DELETE FROM streck WHERE id = ${streck_id}
    `;
  } catch (error) {
    console.error('Error removing streck with id:', streck_id, 'error:', error);
  }

  revalidatePath(`/dashboard/admin/listan/${user_id}`);
}
