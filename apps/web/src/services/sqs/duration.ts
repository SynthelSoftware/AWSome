export const unitSeconds = { Seconds: 1, Minutes: 60, Hours: 3600, Days: 86_400 } as const;
export type Unit = keyof typeof unitSeconds;
export interface Duration {
  amount: string;
  unit: Unit;
}

/** In the largest unit that needs no fraction. */
export function toDuration(seconds: number): Duration {
  const unit = (['Days', 'Hours', 'Minutes'] as const).find(
    (name) => seconds > 0 && seconds % unitSeconds[name] === 0,
  );
  return { amount: String(seconds / unitSeconds[unit ?? 'Seconds']), unit: unit ?? 'Seconds' };
}
/** SQS takes times as text. An empty one stays empty and fails validation. */
export const toSeconds = ({ amount, unit }: Duration) =>
  amount.trim() ? String(Number(amount) * unitSeconds[unit]) : '';

export function durationText(seconds: number) {
  const { amount, unit } = toDuration(seconds);
  return `${amount} ${amount === '1' ? unit.slice(0, -1) : unit}`;
}
