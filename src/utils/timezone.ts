/**
 * Get current UTC time
 */
export function getUTCTime(): Date {
  return new Date()
}

/**
 * Parse a date string as UTC time
 * "2026-03-10T22:00:00Z" means 22:00 UTC
 */
export function parseDateAsUTC(dateString: string): Date {
  return new Date(dateString)
}

/**
 * Format date in UTC
 */
export function formatUTCDate(date: Date, options: Intl.DateTimeFormatOptions = {}): string {
  return date.toLocaleDateString('en-US', {
    ...options,
    timeZone: 'UTC'
  })
}
