import { and, asc, count, desc, eq, ilike, or, sql as expression } from 'drizzle-orm';
import { getDb, runQuery, sql } from './db';
import { events, items, settings, users } from './db-schema';
import type {
  User,
  UserForm,
  EventsTable,
  EventForm,
  TimeReport,
  PicklistItem,
} from '@/app/lib/definitions';
import { unstable_noStore as noStore } from 'next/cache';
import { reportUnexpectedError } from './report-unexpected-error';

const ITEMS_PER_PAGE = 7;

export async function fetchUserById(id: string) {
  noStore();
  try {
    const data = await sql<UserForm>`
      SELECT
        id,
        name,
        email,
        balance,
        role,
        is_admin AS "isAdmin",
        image_nice_url,
        image_chaotic_url,
        nickname,
        likes,
        dislikes,
        title,
        priority,
        food_pref
      FROM users
      WHERE users.id = ${id};
    `;

    const user = data.rows.map((user) => ({
      ...user,
    }));
    return user[0];
  } catch (error) {
    throw new Error('Failed to fetch user.', { cause: error });
  }
}

export async function fetchEventById(id: string, viewerId: string | null = null) {
  noStore();

  try {
    const data = await sql<EventForm>`
      SELECT
        events.id,
        events.name,
        events.date,
        events.start_work_time,
        events.start_event_time,
        events.end_work_time,
        events.end_event_time,
        events.locations,
        events.responsible,
        events.type,
        events.sought_workers,
        events.notes,
        events.workers,
        events.reserves,
        events.payment
      FROM events
      WHERE events.id = ${id}
        AND (${viewerId}::uuid IS NULL OR EXISTS (SELECT 1 FROM users WHERE id = ${viewerId}));
    `;

    return data.rows[0];
  } catch (error) {
    throw new Error('Failed to fetch event.', { cause: error });
  }
}

export async function fetchUsers() {
  noStore();
  try {
    return await runQuery(() =>
      getDb().select({ id: users.id, name: users.name }).from(users).orderBy(asc(users.name)),
    );
  } catch (error) {
    throw new Error('Failed to fetch all users.', { cause: error });
  }
}

export async function fetchItems() {
  noStore();
  try {
    return await runQuery(() =>
      getDb()
        .select({ id: items.id, type: items.type, name: items.name })
        .from(items)
        .orderBy(desc(items.name)),
    );
  } catch (error) {
    throw new Error('Failed to fetch items.', { cause: error });
  }
}

export async function getUser(email: string) {
  try {
    const user = await sql`SELECT * FROM users WHERE email=${email}`;
    return user.rows[0] as User;
  } catch (error) {
    throw new Error('Failed to fetch user.', { cause: error });
  }
}

export async function fetchEventsPagesAdmin(query: string) {
  noStore();
  try {
    const [result] = await runQuery(() =>
      getDb()
        .select({ total: count() })
        .from(events)
        .where(ilike(events.name, `%${query}%`)),
    );
    return Math.ceil(result.total / ITEMS_PER_PAGE);
  } catch (error) {
    throw new Error('Failed to fetch number of events.', { cause: error });
  }
}

function userSearch(query: string) {
  const pattern = `%${query}%`;
  return [
    ilike(users.email, pattern),
    ilike(users.name, pattern),
    ilike(expression`${users.balance}::text`, pattern),
  ];
}

const streckRoles = or(
  ilike(users.role, 'Marskalk'),
  ilike(users.role, 'WraQ'),
  ilike(users.role, 'Qnekt'),
);

export async function fetchUsersPages(query: string) {
  noStore();
  try {
    const [result] = await runQuery(() =>
      getDb()
        .select({ total: count() })
        .from(users)
        .where(or(...userSearch(query))),
    );
    return Math.ceil(result.total / ITEMS_PER_PAGE);
  } catch (error) {
    throw new Error('Failed to fetch number of users.', { cause: error });
  }
}

export async function fetchStreckUsersPages(query: string) {
  noStore();
  try {
    const [result] = await runQuery(() =>
      getDb()
        .select({ total: count() })
        .from(users)
        .where(and(or(...userSearch(query)), streckRoles)),
    );
    return Math.ceil(result.total / ITEMS_PER_PAGE);
  } catch (error) {
    throw new Error('Failed to fetch number of users.', { cause: error });
  }
}

const userList = {
  id: users.id,
  name: users.name,
  email: users.email,
  image_nice_url: users.image_nice_url,
  image_chaotic_url: users.image_chaotic_url,
  balance: users.balance,
  role: users.role,
};

const userSortColumns = {
  name: users.name,
  email: users.email,
  role: users.role,
  balance: users.balance,
};

export async function fetchFilteredUsers(
  query: string,
  currentPage: number,
  sort: keyof typeof userSortColumns = 'name',
  order: 'DESC' | 'ASC' = 'ASC',
) {
  noStore();
  const offset = (currentPage - 1) * ITEMS_PER_PAGE;
  try {
    if (!Object.hasOwn(userSortColumns, sort) || (order !== 'ASC' && order !== 'DESC')) {
      throw new Error('Invalid user ordering');
    }
    const column = userSortColumns[sort];
    const ordering = order === 'DESC' ? desc(column) : asc(column);
    // The existing balance sort searches account fields. Other sorts also match nickname suffixes.
    const nickname = sort === 'balance' ? undefined : ilike(users.nickname, `%${query}`);
    const match = or(...userSearch(query), ilike(users.role, `%${query}%`), nickname);

    return await runQuery(() =>
      getDb()
        .select({ ...userList, nickname: users.nickname })
        .from(users)
        .where(match)
        .orderBy(ordering)
        .limit(ITEMS_PER_PAGE)
        .offset(offset),
    );
  } catch (error) {
    throw new Error('Failed to fetch users.', { cause: error });
  }
}

export async function fetchStreckFilteredUsers(query: string, currentPage: number) {
  noStore();
  const offset = (currentPage - 1) * ITEMS_PER_PAGE;
  try {
    const match = or(...userSearch(query), ilike(users.role, `%${query}%`));
    return await runQuery(() =>
      getDb()
        .select(userList)
        .from(users)
        .where(and(match, streckRoles))
        .orderBy(asc(users.name))
        .limit(ITEMS_PER_PAGE)
        .offset(offset),
    );
  } catch (error) {
    throw new Error('Failed to fetch users.', { cause: error });
  }
}

export async function fetchFilteredEventsAdmin(
  query: string,
  currentPage: number,
  sort: 'name' | 'date' = 'date',
) {
  noStore();
  const orderByColumn = sort === 'name' ? 'name' : 'date';
  const offset = (currentPage - 1) * ITEMS_PER_PAGE;

  try {
    let queryResult;
    if (orderByColumn === 'name') {
      queryResult = await sql<EventsTable>`
        SELECT
          events.id,
          events.name,
          events.date,
          events.type
        FROM events
        WHERE
          events.name ILIKE ${`%${query}%`}
        ORDER BY events.name DESC
        LIMIT ${ITEMS_PER_PAGE} OFFSET ${offset}
      `;
    } else {
      queryResult = await sql<EventsTable>`
        SELECT
          events.id,
          events.name,
          events.date,
          events.type
        FROM events
        WHERE
          events.name ILIKE ${`%${query}%`}
        ORDER BY events.date DESC
        LIMIT ${ITEMS_PER_PAGE} OFFSET ${offset}
      `;
    }

    return queryResult.rows;
  } catch (error) {
    throw new Error('Failed to fetch events.', { cause: error });
  }
}

export async function fetchTimeReport(event_id: string, user_id: string) {
  noStore();
  try {
    const report = await sql<TimeReport>`
      SELECT
        event_id,
        user_id,
        start_time,
        end_time
      FROM time_reports
      WHERE
        (event_id = ${event_id}) AND (user_id = ${user_id});
    `;

    return report.rows.length != 0 ? report.rows[0] : null;
  } catch (error) {
    throw new Error('Failed to fetch balance', { cause: error });
  }
}

export async function fetchUserStrecks(id: string) {
  noStore();

  try {
    const result = await sql`
      SELECT *
      FROM streck
      WHERE
        streck.user_id = ${id}
        AND (num_streck IS DISTINCT FROM 0 OR amount IS DISTINCT FROM 0)
    `;

    return result.rows;
  } catch (error) {
    throw new Error('Failed to fetch users streck', { cause: error });
  }
}

export async function fetchUserLogs(id: string) {
  noStore();

  try {
    const result = await sql`
      SELECT logs.*, admins.name AS admin_name
      FROM logs
      LEFT JOIN users AS admins ON logs.admin_id = admins.id
      WHERE logs.user_id = ${id}
    `;
    return result.rows;
  } catch (error) {
    throw new Error('Failed to fetch users logs', { cause: error });
  }
}

export async function fetchAllStreck() {
  noStore();
  try {
    const result = await sql`
      SELECT *
      FROM streck
    `;

    return result.rows;
  } catch (error) {
    throw new Error('Failed to fetch all streck', { cause: error });
  }
}

const publicProfile = {
  name: users.name,
  image_nice_url: users.image_nice_url,
  image_chaotic_url: users.image_chaotic_url,
  role: users.role,
  likes: users.likes,
  dislikes: users.dislikes,
};

export async function fetchUsersForDisplay() {
  noStore();
  try {
    return await runQuery(() => getDb().select(publicProfile).from(users));
  } catch (error) {
    reportUnexpectedError(error);
  }
}

export async function fetchMembersByRole(role: string) {
  noStore();
  try {
    return await runQuery(() =>
      getDb()
        .select({
          ...publicProfile,
          nickname: users.nickname,
          title: users.title,
          priority: users.priority,
        })
        .from(users)
        .where(eq(users.role, role))
        .orderBy(asc(users.priority)),
    );
  } catch (error) {
    throw new Error(`Failed to fetch members with role: ${role}`, { cause: error });
  }
}

export type DisplayUser = Awaited<ReturnType<typeof fetchMembersByRole>>[number];

export async function getUpcomingPub() {
  try {
    const twentyFourHoursAgo = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

    const res = await sql<EventsTable>`
      SELECT 
        *
      FROM
        events
      WHERE
        (type = 1 OR type = 2)
        AND
        events.date > ${twentyFourHoursAgo}
      ORDER BY date ASC
      LIMIT 1
    `;

    return res.rows[0];
  } catch (error) {
    throw new Error('Failed to fetch upcoming event.', { cause: error });
  }
}

async function getSetting(key: string) {
  noStore();
  try {
    const [setting] = await runQuery(() =>
      getDb().select().from(settings).where(eq(settings.key, key)),
    );
    return setting;
  } catch (error) {
    reportUnexpectedError(error);
  }
}

export const getStreckPrice = () => getSetting('streck_price');
export const getSwishNumber = () => getSetting('swish_number');
export const getFlipperCode = () => getSetting('flipper_kod');
export const getSkoldCode = () => getSetting('skold_kod');

export async function fetchBank() {
  noStore();
  try {
    const result = await sql`
      SELECT
        COALESCE(SUM(u.balance), 0) as bank_amount
      FROM
        users u
    `;

    return result.rows[0];
  } catch (error) {
    reportUnexpectedError(error);
  }
}

export async function fetchPicklist(event_id: string) {
  noStore();
  try {
    const picklist = await sql<PicklistItem>`
      SELECT
        picklist_items.item_id,
        items.name,
        picklist_items.count
      FROM
        picklist_items INNER JOIN items
        ON picklist_items.item_id = items.id
      WHERE
        picklist_items.event_id = ${event_id};
    `;

    return picklist.rows === undefined ? [] : picklist.rows;
  } catch (error) {
    throw new Error('Failed to fetch picklist', { cause: error });
  }
}
