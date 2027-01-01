const dateFormat = new Intl.DateTimeFormat('en-US', { dateStyle: 'long', timeStyle: 'long' });

export function formatDate(iso: string | number | undefined): string {
  return iso ? dateFormat.format(new Date(iso)) : '-';
}

/** The time of day somewhere else, such as "11:24 AM EST". */
export function localTime(timeZone: string, now: Date): string {
  return new Intl.DateTimeFormat('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    timeZoneName: 'short',
    timeZone,
  }).format(now);
}

/** 1536 → "1.5 KB", counting 1,024 bytes to a KB as the AWS console does. */
export function formatBytes(bytes: number | undefined): string {
  if (bytes === undefined) return '-';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const unit = Math.min(bytes > 0 ? Math.floor(Math.log2(bytes) / 10) : 0, units.length - 1);
  return `${(bytes / 1024 ** unit).toFixed(unit ? 1 : 0)} ${units[unit]}`;
}
