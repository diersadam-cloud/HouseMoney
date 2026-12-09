package app.familyhub.display;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.os.Bundle;
import android.os.Process;
import android.view.KeyEvent;
import android.view.WindowManager;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(FamilyHubDevicePlugin.class);
        super.onCreate(savedInstanceState);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        installCrashRecovery();
    }

    /** After an unexpected crash, reopen Family Hub two seconds later instead of leaving the tablet on the launcher. */
    private void installCrashRecovery() {
        final Thread.UncaughtExceptionHandler previous = Thread.getDefaultUncaughtExceptionHandler();
        Thread.setDefaultUncaughtExceptionHandler((thread, error) -> {
            try {
                Intent restart = new Intent(getApplicationContext(), MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TASK);
                PendingIntent pi = PendingIntent.getActivity(getApplicationContext(), 1, restart, PendingIntent.FLAG_ONE_SHOT | PendingIntent.FLAG_IMMUTABLE);
                AlarmManager am = (AlarmManager) getSystemService(Context.ALARM_SERVICE);
                am.set(AlarmManager.RTC, System.currentTimeMillis() + 2000, pi);
            } catch (RuntimeException ignored) {
                // fall through to the system handler
            }
            if (previous != null) previous.uncaughtException(thread, error); else { Process.killProcess(Process.myPid()); System.exit(10); }
        });
    }

    /** In Device Owner kiosk mode with "hold this volume", the hardware volume keys do nothing. */
    @Override
    public boolean dispatchKeyEvent(KeyEvent event) {
        int k = event.getKeyCode();
        boolean volumeKey = k == KeyEvent.KEYCODE_VOLUME_UP || k == KeyEvent.KEYCODE_VOLUME_DOWN || k == KeyEvent.KEYCODE_VOLUME_MUTE;
        if (volumeKey && getSharedPreferences(FamilyHubDevicePlugin.PREFS, MODE_PRIVATE).getBoolean("swallowVolumeKeys", false)) return true;
        return super.dispatchKeyEvent(event);
    }
}
