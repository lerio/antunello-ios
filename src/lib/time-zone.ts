/**
 * The device's IANA timezone. The database attributes dates in it, so a payment
 * just after local midnight on the 1st belongs to the month the user thinks it
 * does. Hermes omits the field on some builds; UTC then matches the old
 * behaviour rather than silently shifting a day.
 */
export function deviceTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
}
