import {
  and,
  asc,
  count,
  desc,
  eq,
  exists,
  getTableColumns,
  gte,
  ilike,
  inArray,
  or,
  sql,
  sum,
} from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { getDb, runQuery } from './db';
import {
  events,
  items,
  logs,
  picklist_items,
  settings,
  streck,
  time_reports,
  users,
} from './db-schema';
import { stockholmCalendarDate } from './utils';
import { unstable_noStore as noStore } from 'next/cache';
import { reportUnexpectedError } from './report-unexpected-error';

const ITEMS_PER_PAGE = 7;

export async function fetchUserById(id: string) {
  noStore();
  try {
    const rows = await runQuery(() =>
      getDb()
        .select({
          id: users.id,
          name: users.name,
          email: users.email,
          balance: users.balance,
          role: users.role,
          isAdmin: users.is_admin,
          image_nice_url: users.image_nice_url,
          image_chaotic_url: users.image_chaotic_url,
          nickname: users.nickname,
          likes: users.likes,
          dislikes: users.dislikes,
          title: users.title,
          priority: users.priority,
          food_pref: users.food_pref,
        })
        .from(users)
        .where(eq(users.id, id)),
    );
    return rows.at(0);
  } catch (error) {
    throw new Error('Failed to fetch user.', { cause: error });
  }
}

export async function fetchEventById(id: string, viewerId: string | null = null) {
  noStore();

  try {
    const rows = await runQuery(() => {
      const db = getDb();
      const viewer =
        viewerId === null
          ? undefined
          : exists(db.select({ id: users.id }).from(users).where(eq(users.id, viewerId)));
      return db
        .select()
        .from(events)
        .where(and(eq(events.id, id), viewer));
    });
    return rows.at(0);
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
    const rows = await runQuery(() => getDb().select().from(users).where(eq(users.email, email)));
    return rows.at(0);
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

function userSearch(query: string, searchNickname: boolean) {
  const pattern = `%${query}%`;
  return or(
    ilike(users.email, pattern),
    ilike(users.name, pattern),
    ilike(users.role, pattern),
    ilike(sql`${users.balance}::text`, pattern),
    searchNickname ? ilike(users.nickname, `%${query}`) : undefined,
  );
}

function streckUserSearch(query: string) {
  return and(
    userSearch(query, false),
    or(ilike(users.role, 'Marskalk'), ilike(users.role, 'WraQ'), ilike(users.role, 'Qnekt')),
  );
}

export async function fetchUsersPages(query: string) {
  noStore();
  try {
    const [result] = await runQuery(() =>
      getDb().select({ total: count() }).from(users).where(userSearch(query, true)),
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
      getDb().select({ total: count() }).from(users).where(streckUserSearch(query)),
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
    return await runQuery(() =>
      getDb()
        .select({ ...userList, nickname: users.nickname })
        .from(users)
        .where(userSearch(query, true))
        .orderBy(ordering, asc(users.id))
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
    return await runQuery(() =>
      getDb()
        .select(userList)
        .from(users)
        .where(streckUserSearch(query))
        .orderBy(asc(users.name), asc(users.id))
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
  const sortColumn = sort === 'name' ? events.name : events.date;
  const offset = (currentPage - 1) * ITEMS_PER_PAGE;

  try {
    return await runQuery(() =>
      getDb()
        .select({ id: events.id, name: events.name, date: events.date, type: events.type })
        .from(events)
        .where(ilike(events.name, `%${query}%`))
        .orderBy(desc(sortColumn), asc(events.id))
        .limit(ITEMS_PER_PAGE)
        .offset(offset),
    );
  } catch (error) {
    throw new Error('Failed to fetch events.', { cause: error });
  }
}

export async function fetchTimeReport(event_id: string, user_id: string) {
  noStore();
  try {
    const [report] = await runQuery(() =>
      getDb()
        .select()
        .from(time_reports)
        .where(and(eq(time_reports.event_id, event_id), eq(time_reports.user_id, user_id))),
    );
    return report ?? null;
  } catch (error) {
    throw new Error('Failed to fetch balance', { cause: error });
  }
}

export async function fetchUserStrecks(id: string) {
  noStore();

  try {
    return await runQuery(() =>
      getDb()
        .select()
        .from(streck)
        .where(
          and(
            eq(streck.user_id, id),
            or(
              sql`${streck.num_streck} IS DISTINCT FROM 0`,
              sql`${streck.amount} IS DISTINCT FROM 0`,
            ),
          ),
        ),
    );
  } catch (error) {
    throw new Error('Failed to fetch users streck', { cause: error });
  }
}

export async function fetchUserLogs(id: string) {
  noStore();
  const admins = alias(users, 'admins');

  try {
    return await runQuery(() =>
      getDb()
        .select({ ...getTableColumns(logs), admin_name: admins.name })
        .from(logs)
        .leftJoin(admins, eq(logs.admin_id, admins.id))
        .where(eq(logs.user_id, id)),
    );
  } catch (error) {
    throw new Error('Failed to fetch users logs', { cause: error });
  }
}

export async function fetchAllStreck() {
  noStore();

  try {
    return await runQuery(() => getDb().select().from(streck));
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
    const [upcoming] = await runQuery(() =>
      getDb()
        .select({ name: events.name, date: events.date })
        .from(events)
        .where(and(inArray(events.type, [1, 2]), gte(events.date, stockholmCalendarDate())))
        .orderBy(asc(events.date), asc(events.id))
        .limit(1),
    );
    return upcoming;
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
    const [bank] = await runQuery(() =>
      getDb()
        .select({ bank_amount: sql`coalesce(${sum(users.balance)}, 0)`.mapWith(String) })
        .from(users),
    );
    return bank;
  } catch (error) {
    reportUnexpectedError(error);
  }
}

export async function fetchPicklist(event_id: string) {
  noStore();
  try {
    return await runQuery(() =>
      getDb()
        .select({ item_id: picklist_items.item_id, name: items.name, count: picklist_items.count })
        .from(picklist_items)
        .innerJoin(items, eq(picklist_items.item_id, items.id))
        .where(eq(picklist_items.event_id, event_id)),
    );
  } catch (error) {
    throw new Error('Failed to fetch picklist', { cause: error });
  }
}
