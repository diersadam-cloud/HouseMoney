package app.familyhub.display;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;

/** Restores volume limits after a restart and, in kiosk mode, opens Family Hub. */
public class BootReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        String a = intent.getAction();
        if (!Intent.ACTION_BOOT_COMPLETED.equals(a) && !Intent.ACTION_LOCKED_BOOT_COMPLETED.equals(a) && !Intent.ACTION_MY_PACKAGE_REPLACED.equals(a)) return;
        DeviceGuard.get(context).start();
        SharedPreferences p = context.getSharedPreferences(FamilyHubDevicePlugin.PREFS, Context.MODE_PRIVATE);
        // Android lets a Device Owner start its activity from the background; others can't.
        if (p.getBoolean("kioskEnabled", false) && p.getBoolean("autoLaunch", true) && KioskController.isDeviceOwner(context)) {
            Intent open = new Intent(context, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            context.startActivity(open);
        }
    }
}
