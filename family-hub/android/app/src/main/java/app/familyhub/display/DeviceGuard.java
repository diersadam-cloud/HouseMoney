package app.familyhub.display;

import android.content.Context;
import android.content.SharedPreferences;
import android.database.ContentObserver;
import android.media.AudioManager;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;

/**
 * Keeps media volume inside the administrator's range (and at the held level when
 * "hold this volume" is on) whenever it changes on the tablet, including after a reboot.
 * This is the supported alternative to blocking the volume buttons system-wide, which
 * Android only offers in a way that also blocks the remote volume control.
 */
final class DeviceGuard {
    private static DeviceGuard instance;
    private final Context ctx;
    private final AudioManager audio;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private boolean started = false;
    private volatile boolean paused = false;

    private DeviceGuard(Context c) {
        ctx = c.getApplicationContext();
        audio = (AudioManager) ctx.getSystemService(Context.AUDIO_SERVICE);
    }

    static synchronized DeviceGuard get(Context c) {
        if (instance == null) instance = new DeviceGuard(c);
        return instance;
    }

    void pause(boolean p) { paused = p; }

    void start() {
        if (started) return;
        started = true;
        ctx.getContentResolver().registerContentObserver(Settings.System.CONTENT_URI, true, new ContentObserver(handler) {
            @Override public void onChange(boolean selfChange) { enforce(); }
        });
        enforce(); // restore the configured level after a restart
    }

    void enforce() {
        if (paused) return;
        SharedPreferences p = ctx.getSharedPreferences(FamilyHubDevicePlugin.PREFS, Context.MODE_PRIVATE);
        if (!p.contains("volTarget")) return; // no policy received yet
        int max = audio.getStreamMaxVolume(AudioManager.STREAM_MUSIC);
        int current = VolumeMath.toPercent(audio.getStreamVolume(AudioManager.STREAM_MUSIC), max);
        int want = VolumeMath.guardLevel(current, p.getInt("volTarget", current), p.getInt("volMin", 0), p.getInt("volMax", 100), p.getBoolean("volHold", false));
        if (Math.abs(want - current) > 100 / Math.max(1, max)) audio.setStreamVolume(AudioManager.STREAM_MUSIC, VolumeMath.toIndex(want, max), 0);
    }
}
