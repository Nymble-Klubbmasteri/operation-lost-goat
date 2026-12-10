import type { CalendarDate } from './calendar-date';
import type { events, time_reports } from './db-schema';
import type { fetchUserById, fetchPicklist } from './data';

// This file contains type definitions for your data.
// It describes the shape of the data, and what data type each property should accept.
// For simplicity of teaching, we're manually defining these types.
// However, these types are generated automatically if you're using an ORM such as Prisma.
export type User = {
  id?: string;
  name: string;
  email: string;
  password: string;
  image_nice_url: string;
  image_chaotic_url: string;
  balance: string;
  role: string;
  nickname: string;
  priority: number;
  food_pref: string;
};

export type DisplayEvent = {
  name: string;
  date: CalendarDate | null;
};

export type Event = {
  id: string;
  name: string;
  start_work_time: string;
  start_event_time: string;
  end_event_time: string;
  end_work_time: string;
  locations: string;
  responsible: string;
  type: number;
  sought_workers: number;
  date: CalendarDate | null;
  notes: string;
  workers: string[];
  reserves: string[];
};

export type Streck = {
  id: string;
  user_id: string;
  amount: number;
  num_streck: number;
  date: CalendarDate | null;
};

export type UsersTable = {
  id: string;
  name: string;
  email: string;
  image_url: string;
  balance: number;
  role: string;
};

export type FormattedUsersTable = {
  id: string;
  name: string;
  email: string;
  image_url: string;
  balance: number;
};

export type EventsTable = {
  id: string;
  name: string;
  date: CalendarDate | null;
  type: number;
};

export type UserField = {
  id: string;
  name: string;
};

export type EventField = {
  id: string;
  name: string;
};

export type UserForm = NonNullable<Awaited<ReturnType<typeof fetchUserById>>>;

export type EventForm = typeof events.$inferSelect;

export type Setting = {
  key: string;
  value: string;
};

export type UpdateBalanceForm = {
  user_id: string;
  diff: string;
  admin_id: string;
};

export type TimeReport = typeof time_reports.$inferSelect;

export type Item = {
  id: number;
  name: string;
  price: number;
  price_l2: number;
  type: number;
};

export type PicklistItem = Awaited<ReturnType<typeof fetchPicklist>>[number];
