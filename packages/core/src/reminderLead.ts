import { z } from 'zod';

export const LEAD_UNITS = ['minutes', 'hours', 'days', 'weeks', 'months'] as const;
export type LeadUnit = (typeof LEAD_UNITS)[number];

/** The most of each unit before something that a reminder can come. */
export const MAX_LEAD: Readonly<Record<LeadUnit, number>> = { minutes: 999, hours: 99, days: 99, weeks: 52, months: 12 };

/** How long before something a reminder comes; an amount of 0 is at its start. */
export const reminderLeadSchema = z
  .object({ amount: z.number().int().min(0), unit: z.enum(LEAD_UNITS) })
  .refine((lead) => lead.amount <= MAX_LEAD[lead.unit]);
export type ReminderLead = Readonly<z.infer<typeof reminderLeadSchema>>;

/**
 * The moment `lead` before `start`. Days, weeks and months go by the calendar, so the hour stays the same
 * when the clock changes between them; a month before the 31st is the last day of a shorter month.
 */
export function momentBefore(start: number, { amount, unit }: ReminderLead): Date {
  const at = new Date(start);
  switch (unit) {
    case 'minutes':
      return new Date(start - amount * 60_000);
    case 'hours':
      return new Date(start - amount * 3_600_000);
    case 'days':
      at.setDate(at.getDate() - amount);
      return at;
    case 'weeks':
      at.setDate(at.getDate() - amount * 7);
      return at;
    case 'months': {
      const day = at.getDate();
      at.setDate(1);
      at.setMonth(at.getMonth() - amount);
      at.setDate(Math.min(day, new Date(at.getFullYear(), at.getMonth() + 1, 0).getDate()));
      return at;
    }
  }
}

/** The fewest and the most whole days a lead can span, whatever the month. */
export function leadDays({ amount, unit }: ReminderLead): { min: number; max: number } {
  switch (unit) {
    case 'minutes':
      return { min: Math.floor(amount / 1440), max: Math.ceil(amount / 1440) };
    case 'hours':
      return { min: Math.floor(amount / 24), max: Math.ceil(amount / 24) };
    case 'days':
      return { min: amount, max: amount };
    case 'weeks':
      return { min: amount * 7, max: amount * 7 };
    case 'months':
      return { min: amount * 28, max: amount * 31 };
  }
}
