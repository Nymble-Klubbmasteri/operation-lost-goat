export function canViewRestrictedEvents(role: string | null | undefined): boolean {
  return role === 'Marskalk' || role === 'WraQ';
}

export function canViewEvent(role: string | null | undefined, eventType: number | null): boolean {
  return Boolean(role) && (eventType !== 3 || canViewRestrictedEvents(role));
}
