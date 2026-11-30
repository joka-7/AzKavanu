import { registerPlugin } from '@capacitor/core';
import type { DeviceCalendarEvent } from '@kavanu/core';

/** The app's own Android plugin (DeviceCalendarPlugin.java): the phone's calendar app, on a filled-in new event. */
interface DeviceCalendarPlugin {
  insertEvent(event: DeviceCalendarEvent): Promise<void>;
}

const DeviceCalendar = registerPlugin<DeviceCalendarPlugin>('DeviceCalendar');

export class NoCalendarAppError extends Error {
  constructor() {
    super('No calendar app on this device');
  }
}

/** Opens the phone's own calendar app with the event filled in; the person saves it there. Android app only. */
export async function addToDeviceCalendar(event: DeviceCalendarEvent): Promise<void> {
  try {
    await DeviceCalendar.insertEvent(event);
  } catch (err) {
    if (typeof err === 'object' && err !== null && 'code' in err && err.code === 'NO_CALENDAR_APP') throw new NoCalendarAppError();
    throw err;
  }
}
