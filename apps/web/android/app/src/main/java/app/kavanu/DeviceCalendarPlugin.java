package app.kavanu;

import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.provider.CalendarContract;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Opens the phone's own calendar app on a new event, already filled in; the person saves it
 * there. Works with whichever calendar app the phone uses, needs no calendar permission, and
 * reads nothing back.
 */
@CapacitorPlugin(name = "DeviceCalendar")
public class DeviceCalendarPlugin extends Plugin {

    @PluginMethod
    public void insertEvent(PluginCall call) {
        String title = call.getString("title");
        Double begin = call.getDouble("begin");
        Double end = call.getDouble("end");
        if (title == null || begin == null || end == null) {
            call.reject("title, begin and end are required");
            return;
        }
        Intent intent = new Intent(Intent.ACTION_INSERT)
                .setData(CalendarContract.Events.CONTENT_URI)
                .putExtra(CalendarContract.EXTRA_EVENT_BEGIN_TIME, begin.longValue())
                .putExtra(CalendarContract.EXTRA_EVENT_END_TIME, end.longValue())
                .putExtra(CalendarContract.Events.TITLE, title);
        String description = call.getString("description");
        if (description != null) intent.putExtra(CalendarContract.Events.DESCRIPTION, description);
        String rrule = call.getString("rrule");
        if (rrule != null) intent.putExtra(CalendarContract.Events.RRULE, rrule);
        try {
            getActivity().startActivity(intent);
            call.resolve();
        } catch (ActivityNotFoundException e) {
            call.reject("No calendar app on this device", "NO_CALENDAR_APP");
        }
    }
}
