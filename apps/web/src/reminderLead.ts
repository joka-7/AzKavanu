/** How long before a session a reminder may come, in minutes. */
export const REMINDER_LEADS: readonly number[] = [0, 10, 15, 30, 60];

const toMinutes = (time: string): number => {
  const [h = 0, m = 0] = time.split(':').map(Number);
  return h * 60 + m;
};

/** The `HH:MM` that is `lead` minutes before `start`. A reminder belongs to its study day, so it never moves to the day before. */
export function minutesBefore(start: string, lead: number): string {
  const at = Math.max(0, toMinutes(start) - lead);
  return `${String(Math.floor(at / 60)).padStart(2, '0')}:${String(at % 60).padStart(2, '0')}`;
}

/** How many minutes `earlier` is before `start`; 0 when it is not before it. */
export const minutesBetween = (earlier: string, start: string): number => Math.max(0, toMinutes(start) - toMinutes(earlier));
