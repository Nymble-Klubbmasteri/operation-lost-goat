'use client';
import {
  UserGroupIcon,
  TicketIcon,
  NewspaperIcon,
  InboxStackIcon,
  UserIcon,
  WrenchIcon,
  UsersIcon,
  CurrencyDollarIcon,
  CalendarIcon,
  ArrowDownOnSquareIcon,
  ClipboardIcon,
} from '@heroicons/react/24/outline';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef } from 'react';
import clsx from 'clsx';

// Map of links to display in the side navigation.
// Depending on the size of the application, this would be stored in a database.
const links = [
  {
    name: 'Strecka',
    href: '/dashboard',
    icon: TicketIcon,
    adminProtect: false,
    marskalkProtect: false,
  },
  {
    name: 'Medlemmar',
    matchPrefix: '/dashboard/members',
    href: '/dashboard/members/marskalkar',
    icon: UsersIcon,
    adminProtect: false,
    marskalkProtect: false,
  },
  {
    name: 'Profil',
    href: '/dashboard/profile',
    icon: UserIcon,
    adminProtect: false,
    marskalkProtect: false,
  },
  {
    name: 'Event',
    href: '/dashboard/events',
    icon: NewspaperIcon,
    adminProtect: false,
    marskalkProtect: false,
  },
  {
    name: 'Mitt Schema',
    mobileName: 'Schema',
    href: '/dashboard/schedule',
    icon: CalendarIcon,
    adminProtect: false,
    marskalkProtect: false,
  },
  {
    name: 'Sortiment',
    href: '/dashboard/items',
    icon: ClipboardIcon,
    adminProtect: false,
    marskalkProtect: false,
  },
  {
    name: 'Administrera Användare',
    mobileName: 'Användare',
    href: '/dashboard/admin/users',
    icon: UserGroupIcon,
    adminProtect: true,
    marskalkProtect: false,
  },
  {
    name: 'Administrera Event',
    mobileName: 'Admin: event',
    href: '/dashboard/admin/events',
    icon: InboxStackIcon,
    adminProtect: true,
    marskalkProtect: false,
  },
  {
    name: 'Administrera Sortiment',
    mobileName: 'Admin: varor',
    href: '/dashboard/admin/items',
    icon: ClipboardIcon,
    adminProtect: true,
    marskalkProtect: false,
  },
  {
    name: 'Administrera Sidan',
    mobileName: 'Admin: sidan',
    href: '/dashboard/admin/administration',
    icon: WrenchIcon,
    adminProtect: true,
    marskalkProtect: false,
  },
  {
    name: 'Administrera Listan',
    mobileName: 'Admin: listan',
    href: '/dashboard/admin/listan',
    icon: CurrencyDollarIcon,
    adminProtect: true,
    marskalkProtect: false,
  },
  {
    name: 'Exportera',
    href: '/dashboard/admin/export',
    icon: ArrowDownOnSquareIcon,
    adminProtect: true,
    marskalkProtect: false,
  },
];

export default function NavLinks({ role, admin }: { role: string; admin: string }) {
  const pathname = usePathname();
  const router = useRouter();
  const previousPath = useRef(pathname);

  useEffect(() => {
    const controller = new AbortController();
    let checking = false;

    async function refreshPermissions() {
      if (checking || document.visibilityState !== 'visible') return;
      checking = true;
      try {
        const response = await fetch('/api/session/permissions', { signal: controller.signal });
        if (response.status === 401) {
          router.refresh();
        } else if (response.ok) {
          const permissions = await response.json();
          if (permissions.role !== role || permissions.admin !== admin) router.refresh();
        }
      } catch {
        // A later navigation or return to the tab can retry the check.
      } finally {
        checking = false;
      }
    }

    // The dashboard layout persists during client navigation.
    if (previousPath.current !== pathname) {
      previousPath.current = pathname;
      void refreshPermissions();
    }
    document.addEventListener('visibilitychange', refreshPermissions);
    window.addEventListener('focus', refreshPermissions);
    return () => {
      controller.abort();
      document.removeEventListener('visibilitychange', refreshPermissions);
      window.removeEventListener('focus', refreshPermissions);
    };
  }, [pathname, role, admin, router]);

  return (
    <>
      {links.map((link) => {
        const LinkIcon = link.icon;
        const matchPrefix = link.matchPrefix ?? link.href;
        const isActive =
          pathname === link.href ||
          (link.href !== '/dashboard' &&
            (pathname === matchPrefix || pathname.startsWith(`${matchPrefix}/`)));
        if (link.adminProtect) {
          if (admin !== 'Yes') {
            return null;
          }
        }
        if (link.marskalkProtect) {
          if (
            (role === 'Killing' ||
              role === 'Inaktiv' ||
              role === 'Utesluten' ||
              role === 'Qnekt') &&
            admin !== 'Yes'
          ) {
            return null;
          }
        }
        return (
          <Link
            key={link.name}
            href={link.href}
            aria-label={link.name}
            aria-current={pathname === link.href ? 'page' : isActive ? 'location' : undefined}
            className={clsx(
              'flex h-16 w-[calc(25%-0.375rem)] flex-none flex-col items-center justify-center gap-1 rounded-md px-1 py-2 text-xs font-medium hover:bg-sky-100 hover:text-blue-600 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 md:h-[48px] md:w-full md:flex-row md:justify-start md:gap-2 md:p-2 md:px-3 md:text-sm dark:hover:bg-sky-900 dark:hover:text-blue-400',
              {
                'bg-sky-100 text-blue-600 dark:bg-sky-900 dark:text-blue-400': isActive,
                'bg-surface-light dark:bg-surface-dark': !isActive,
              },
            )}
          >
            <LinkIcon className="h-5 w-5 md:h-6 md:w-6" />
            <p className="max-w-full break-words text-center leading-tight md:hidden">
              {link.mobileName ?? link.name}
            </p>
            <p className="hidden md:block">{link.name}</p>
          </Link>
        );
      })}
    </>
  );
}
