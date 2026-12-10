// Drizzle schema. Generate a reviewed migration when changing database structure.
import {
  pgTable,
  check,
  uuid,
  varchar,
  integer,
  date,
  text,
  foreignKey,
  serial,
  char,
  unique,
  boolean,
} from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';

export const events = pgTable(
  'events',
  {
    id: uuid()
      .default(sql`uuid_generate_v4()`)
      .primaryKey()
      .notNull(),
    name: varchar({ length: 255 }).notNull(),
    start_work_time: varchar({ length: 255 }),
    start_event_time: varchar({ length: 255 }),
    end_event_time: varchar({ length: 255 }),
    end_work_time: varchar({ length: 255 }),
    locations: varchar({ length: 255 }),
    responsible: uuid(),
    type: integer().default(0),
    sought_workers: integer().default(0),
    date: date({ mode: 'string' }).default(sql`now()`),
    notes: text(),
    workers: uuid()
      .array()
      .default(sql`ARRAY[]::uuid[]`),
    reserves: uuid()
      .array()
      .default(sql`ARRAY[]::uuid[]`),
    payment: integer().default(0).notNull(),
  },
  (table) => [check('events_payment_check', sql`payment >= 0`)],
);

export const logs = pgTable('logs', {
  id: uuid()
    .default(sql`uuid_generate_v4()`)
    .primaryKey()
    .notNull(),
  user_id: uuid().notNull(),
  admin_id: uuid().notNull(),
  type: text(),
  value: text(),
  time: date({ mode: 'string' }).default(sql`now()`),
});

export const settings = pgTable('settings', {
  key: text().primaryKey().notNull(),
  value: text().notNull(),
});

export const streck = pgTable('streck', {
  id: uuid()
    .default(sql`uuid_generate_v4()`)
    .primaryKey()
    .notNull(),
  user_id: uuid().notNull(),
  time: date({ mode: 'string' }).default(sql`now()`),
  num_streck: integer(),
  amount: integer(),
});

export const picklist_items = pgTable(
  'picklist_items',
  {
    event_id: uuid().notNull(),
    item_id: integer().notNull(),
    count: integer().notNull(),
  },
  (table) => [
    foreignKey({
      columns: [table.event_id],
      foreignColumns: [events.id],
      name: 'picklist_items_event_id_fkey',
    }),
    foreignKey({
      columns: [table.item_id],
      foreignColumns: [items.id],
      name: 'picklist_items_item_id_fkey',
    }),
    check('picklist_items_count_check', sql`count > 0`),
  ],
);

export const items = pgTable(
  'items',
  {
    id: serial().primaryKey().notNull(),
    name: varchar().notNull(),
    price: integer().notNull(),
    type: integer().notNull(),
    price_l2: integer().default(1000).notNull(),
  },
  (table) => [
    check('items_check', sql`(price_l2 > 0) AND (price_l2 >= price)`),
    check('items_price_check', sql`price > 0`),
  ],
);

export const picklist_reports = pgTable(
  'picklist_reports',
  {
    event_id: uuid().notNull(),
    item_id: integer().notNull(),
    out_count: integer().notNull(),
    in_count: integer().notNull(),
  },
  (table) => [
    foreignKey({
      columns: [table.event_id],
      foreignColumns: [events.id],
      name: 'picklist_reports_event_id_fkey',
    }),
    foreignKey({
      columns: [table.item_id],
      foreignColumns: [items.id],
      name: 'picklist_reports_item_id_fkey',
    }),
  ],
);

export const time_reports = pgTable(
  'time_reports',
  {
    event_id: uuid().notNull(),
    user_id: uuid().notNull(),
    start_time: char({ length: 5 }),
    end_time: char({ length: 5 }),
  },
  (table) => [
    foreignKey({
      columns: [table.event_id],
      foreignColumns: [events.id],
      name: 'time_reports_event_id_fkey',
    }),
    foreignKey({
      columns: [table.user_id],
      foreignColumns: [users.id],
      name: 'time_reports_user_id_fkey',
    }),
  ],
);

export const users = pgTable(
  'users',
  {
    id: uuid()
      .default(sql`uuid_generate_v4()`)
      .primaryKey()
      .notNull(),
    name: varchar({ length: 255 }).notNull(),
    email: text().notNull(),
    password: text().notNull(),
    image_nice_url: varchar({ length: 255 }).default(''),
    image_chaotic_url: varchar({ length: 255 }).default(''),
    likes: varchar({ length: 255 }).default(''),
    dislikes: varchar({ length: 255 }).default(''),
    balance: integer().default(0).notNull(),
    role: varchar({ length: 255 }).default('Killing'),
    is_admin: boolean().default(false).notNull(),
    title: varchar({ length: 255 }).default(''),
    nickname: varchar({ length: 255 }).default(''),
    priority: integer().default(10),
    food_pref: text(),
  },
  (table) => [unique('users_email_key').on(table.email)],
);
