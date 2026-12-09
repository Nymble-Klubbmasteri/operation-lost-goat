import type { CalendarDate } from './calendar-date';

export const STOCKHOLM_TIME_ZONE = 'Europe/Stockholm';

const stockholmDateFormat = new Intl.DateTimeFormat('sv-SE', {
  timeZone: STOCKHOLM_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

export function stockholmCalendarDate(now = new Date()): CalendarDate {
  return stockholmDateFormat.format(now);
}

export function formatCalendarDate(
  date: CalendarDate | null,
  options: Intl.DateTimeFormatOptions = { year: 'numeric', month: 'numeric', day: 'numeric' },
) {
  if (!date) return '—';
  const displayDate = new Date(date + 'T00:00:00Z');
  return Number.isFinite(displayDate.getTime())
    ? new Intl.DateTimeFormat('sv-SE', { ...options, timeZone: 'UTC' }).format(displayDate)
    : '—';
}

export const event_types = [0, 1, 2, 3, 4];

export const eventTypeToString = (type: number | null) => {
  switch (type) {
    case 0:
      return 'Inte arbetspass';
    case 1:
      return 'Fredagspub';
    case 2:
      return 'Storevent';
    case 3:
      return 'Betalevent';
    case 4:
      return 'Betalevent (öppet)';
    default:
      return 'Undefined';
  }
};

export const eventTypeIsPaid = (type: number | null): boolean => {
  switch (type) {
    case 0:
      return false;
    case 1:
      return false;
    case 2:
      return false;
    case 3:
      return true;
    case 4:
      return true;
    default:
      return false;
  }
};

export const item_types = [0, 1, 2, 3, 4, 5];

export const itemTypeToString = (type: number) => {
  switch (type) {
    case 0:
      return 'Kalla drycker';
    case 1:
      return 'Öl';
    case 2:
      return 'Vin';
    case 3:
      return 'Cider';
    case 4:
      return 'Sprit';
    case 5:
      return 'Inventarie';
    default:
      return 'Undefined';
  }
};

export const generatePagination = (currentPage: number, totalPages: number) => {
  // If the total number of pages is 7 or less,
  // display all pages without any ellipsis.
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }

  // If the current page is among the first 3 pages,
  // show the first 3, an ellipsis, and the last 2 pages.
  if (currentPage <= 3) {
    return [1, 2, 3, '...', totalPages - 1, totalPages];
  }

  // If the current page is among the last 3 pages,
  // show the first 2, an ellipsis, and the last 3 pages.
  if (currentPage >= totalPages - 2) {
    return [1, 2, '...', totalPages - 2, totalPages - 1, totalPages];
  }

  // If the current page is somewhere in the middle,
  // show the first page, an ellipsis, the current page and its neighbors,
  // another ellipsis, and the last page.
  return [1, '...', currentPage - 1, currentPage, currentPage + 1, '...', totalPages];
};
