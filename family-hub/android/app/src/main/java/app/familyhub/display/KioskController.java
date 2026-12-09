package app.familyhub.display;

import android.app.Activity;
import android.app.ActivityManager;
import android.app.admin.DevicePolicyManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageManager;
import android.os.BatteryManager;
import android.os.Build;
import android.os.UserManager;
import android.provider.Settings;

import org.json.JSONObject;

import java.util.ArrayList;
import java.util.List;

/**
 * Dedicated-device (kiosk) mode. With Device Owner the app is pinned with no way out,
 * the notification shade/settings/installs are blocked and the app is the home screen.
 * Without Device Owner Android only offers screen pinning, which the user can leave
 * (back + overview); those Device-Owner-only items are reported as unsupported.
 */
final class KioskController {
    private KioskController() {}

    static boolean isDeviceOwner(Context c) {
        DevicePolicyManager dpm = (DevicePolicyManager) c.getSystemService(Context.DEVICE_POLICY_SERVICE);
        return dpm != null && dpm.isDeviceOwnerApp(c.getPackageName());
    }

    static boolean inLockTask(Activity a) {
        ActivityManager am = (ActivityManager) a.getSystemService(Context.ACTIVITY_SERVICE);
        return Build.VERSION.SDK_INT >= 23 && am.getLockTaskModeState() != ActivityManager.LOCK_TASK_MODE_NONE;
    }

    /** Applies the kiosk section of the policy. Returns the features this tablet can't do. */
    static List<String> apply(Activity a, JSONObject kiosk, JSONObject volume, JSONObject screen, boolean exitSuspended) {
        List<String> unsupported = new ArrayList<>();
        boolean enabled = kiosk.optBoolean("enabled", false) && !exitSuspended;
        boolean owner = isDeviceOwner(a);
        a.getSharedPreferences(FamilyHubDevicePlugin.PREFS, Context.MODE_PRIVATE).edit()
            .putBoolean("kioskEnabled", enabled)
            .putBoolean("autoLaunch", kiosk.optBoolean("autoLaunch", true))
            .putBoolean("swallowVolumeKeys", enabled && owner && volume != null && volume.optBoolean("lockButtons", false))
            .apply();
        if (!enabled) { release(a); return unsupported; }
        if (owner) {
            DevicePolicyManager dpm = (DevicePolicyManager) a.getSystemService(Context.DEVICE_POLICY_SERVICE);
            ComponentName admin = new ComponentName(a, FamilyHubAdminReceiver.class);
            dpm.setLockTaskPackages(admin, new String[] { a.getPackageName() });
            boolean blockBar = kiosk.optBoolean("blockStatusBar", true);
            if (Build.VERSION.SDK_INT >= 28) {
                dpm.setLockTaskFeatures(admin, blockBar ? DevicePolicyManager.LOCK_TASK_FEATURE_NONE : DevicePolicyManager.LOCK_TASK_FEATURE_SYSTEM_INFO | DevicePolicyManager.LOCK_TASK_FEATURE_NOTIFICATIONS);
            }
            if (Build.VERSION.SDK_INT >= 23) {
                dpm.setStatusBarDisabled(admin, blockBar);
                dpm.setKeyguardDisabled(admin, true); // boots straight into Family Hub
            }
            restrict(dpm, admin, UserManager.DISALLOW_INSTALL_APPS, kiosk.optBoolean("blockInstalls", true));
            restrict(dpm, admin, UserManager.DISALLOW_INSTALL_UNKNOWN_SOURCES, kiosk.optBoolean("blockInstalls", true));
            restrict(dpm, admin, UserManager.DISALLOW_SAFE_BOOT, true);
            if (Build.VERSION.SDK_INT >= 28) restrict(dpm, admin, UserManager.DISALLOW_CONFIG_BRIGHTNESS, screen != null && screen.optBoolean("lockBrightness", false));
            // Note: DISALLOW_ADJUST_VOLUME is deliberately NOT used — it would also block the
            // remote volume control. Volume keys are swallowed in MainActivity and DeviceGuard
            // restores the allowed level instead.
            if (screen != null && screen.optBoolean("alwaysOn", true)) {
                dpm.setGlobalSetting(admin, Settings.Global.STAY_ON_WHILE_PLUGGED_IN,
                    String.valueOf(BatteryManager.BATTERY_PLUGGED_AC | BatteryManager.BATTERY_PLUGGED_USB | BatteryManager.BATTERY_PLUGGED_WIRELESS));
            }
            // Family Hub becomes the home app, so Home returns here and it starts after a reboot.
            ComponentName home = new ComponentName(a, a.getPackageName() + ".KioskHome");
            a.getPackageManager().setComponentEnabledSetting(home, PackageManager.COMPONENT_ENABLED_STATE_ENABLED, PackageManager.DONT_KILL_APP);
            IntentFilter f = new IntentFilter(Intent.ACTION_MAIN);
            f.addCategory(Intent.CATEGORY_HOME);
            f.addCategory(Intent.CATEGORY_DEFAULT);
            dpm.addPersistentPreferredActivity(admin, f, home);
        } else {
            unsupported.add("blockStatusBar");
            unsupported.add("blockSettings");
            unsupported.add("blockInstalls");
            unsupported.add("volumeButtonsBlocked");
        }
        if (!inLockTask(a)) a.runOnUiThread(() -> { try { a.startLockTask(); } catch (IllegalStateException | SecurityException ignored) { } });
        return unsupported;
    }

    static void restrict(DevicePolicyManager dpm, ComponentName admin, String key, boolean on) {
        if (on) dpm.addUserRestriction(admin, key); else dpm.clearUserRestriction(admin, key);
    }

    /** Leaves kiosk mode and lifts every restriction it set. */
    static void release(Activity a) {
        if (inLockTask(a)) a.runOnUiThread(() -> { try { a.stopLockTask(); } catch (IllegalStateException | SecurityException ignored) { } });
        if (!isDeviceOwner(a)) return;
        DevicePolicyManager dpm = (DevicePolicyManager) a.getSystemService(Context.DEVICE_POLICY_SERVICE);
        ComponentName admin = new ComponentName(a, FamilyHubAdminReceiver.class);
        if (Build.VERSION.SDK_INT >= 23) { dpm.setStatusBarDisabled(admin, false); dpm.setKeyguardDisabled(admin, false); }
        for (String k : new String[] { UserManager.DISALLOW_INSTALL_APPS, UserManager.DISALLOW_INSTALL_UNKNOWN_SOURCES, UserManager.DISALLOW_SAFE_BOOT }) dpm.clearUserRestriction(admin, k);
        if (Build.VERSION.SDK_INT >= 28) dpm.clearUserRestriction(admin, UserManager.DISALLOW_CONFIG_BRIGHTNESS);
        dpm.clearPackagePersistentPreferredActivities(admin, a.getPackageName());
        a.getPackageManager().setComponentEnabledSetting(new ComponentName(a, a.getPackageName() + ".KioskHome"), PackageManager.COMPONENT_ENABLED_STATE_DISABLED, PackageManager.DONT_KILL_APP);
    }
}
