package app.familyhub.display;

import android.Manifest;
import android.app.Activity;
import android.app.admin.DevicePolicyManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.SharedPreferences;
import android.media.AudioDeviceInfo;
import android.media.AudioManager;
import android.media.ToneGenerator;
import android.os.BatteryManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
import android.provider.Settings;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.speech.tts.Voice;
import android.view.WindowManager;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PermissionState;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import org.json.JSONObject;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.UUID;

/**
 * Native device control for wall tablets. Mirrors src/lib/devices/native.ts.
 * Every method reports what actually happened (read back from the system), and
 * getState() lists capabilities so the admin UI can mark unsupported features.
 */
@CapacitorPlugin(name = "FamilyHubDevice", permissions = { @Permission(strings = { Manifest.permission.RECORD_AUDIO }, alias = "microphone") })
public class FamilyHubDevicePlugin extends Plugin {
    static final String PREFS = "fh_device";
    private AudioManager audio;
    private TextToSpeech tts;
    private volatile boolean ttsReady = false;
    private DevicePolicyManager dpm;
    private ComponentName admin;
    private final Handler main = new Handler(Looper.getMainLooper());

    @Override
    public void load() {
        Context ctx = getContext();
        audio = (AudioManager) ctx.getSystemService(Context.AUDIO_SERVICE);
        dpm = (DevicePolicyManager) ctx.getSystemService(Context.DEVICE_POLICY_SERVICE);
        admin = new ComponentName(ctx, FamilyHubAdminReceiver.class);
        tts = new TextToSpeech(ctx, status -> ttsReady = status == TextToSpeech.SUCCESS);
        DeviceGuard.get(ctx).start();
    }

    @Override
    protected void handleOnDestroy() {
        if (tts != null) tts.shutdown();
    }

    private SharedPreferences prefs() {
        return getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    private boolean isDeviceOwner() {
        return dpm != null && dpm.isDeviceOwnerApp(getContext().getPackageName());
    }

    private int maxIndex() {
        return audio.getStreamMaxVolume(AudioManager.STREAM_MUSIC);
    }

    private int volumePercent() {
        return VolumeMath.toPercent(audio.getStreamVolume(AudioManager.STREAM_MUSIC), maxIndex());
    }

    private boolean isMuted() {
        return Build.VERSION.SDK_INT >= 23 && audio.isStreamMute(AudioManager.STREAM_MUSIC);
    }

    /** Sets media volume and returns the level the system actually reports afterwards. */
    int applyVolume(int percent) {
        audio.setStreamVolume(AudioManager.STREAM_MUSIC, VolumeMath.toIndex(percent, maxIndex()), 0);
        return volumePercent();
    }

    private int brightnessPercent() {
        Activity a = getActivity();
        if (a != null) {
            float w = a.getWindow().getAttributes().screenBrightness;
            if (w >= 0) return Math.round(w * 100);
        }
        try {
            return VolumeMath.fromSystemBrightness(Settings.System.getInt(getContext().getContentResolver(), Settings.System.SCREEN_BRIGHTNESS));
        } catch (Settings.SettingNotFoundException e) {
            return -1;
        }
    }

    private JSArray outputs(List<String> activeOut) {
        JSArray arr = new JSArray();
        if (Build.VERSION.SDK_INT < 23) return arr;
        for (AudioDeviceInfo d : audio.getDevices(AudioManager.GET_DEVICES_OUTPUTS)) {
            int t = d.getType();
            boolean bt = t == AudioDeviceInfo.TYPE_BLUETOOTH_A2DP || (Build.VERSION.SDK_INT >= 31 && (t == AudioDeviceInfo.TYPE_BLE_SPEAKER || t == AudioDeviceInfo.TYPE_BLE_HEADSET));
            boolean wired = t == AudioDeviceInfo.TYPE_WIRED_HEADPHONES || t == AudioDeviceInfo.TYPE_WIRED_HEADSET || t == AudioDeviceInfo.TYPE_USB_DEVICE || t == AudioDeviceInfo.TYPE_USB_HEADSET;
            if (!bt && !wired) continue;
            String name = String.valueOf(d.getProductName());
            JSObject o = new JSObject();
            o.put("name", name);
            o.put("type", bt ? "bluetooth" : "wired");
            o.put("connected", true); // Android only lists outputs that are currently connected
            arr.put(o);
            activeOut.add((bt ? "Bluetooth: " : "Wired: ") + name);
        }
        return arr;
    }

    @PluginMethod
    public void getState(PluginCall call) {
        Context ctx = getContext();
        JSObject r = new JSObject();
        r.put("platform", "android");
        r.put("osName", "Android");
        r.put("osVersion", Build.VERSION.RELEASE);
        r.put("model", (Build.MANUFACTURER + " " + Build.MODEL).trim());
        try {
            r.put("appVersion", ctx.getPackageManager().getPackageInfo(ctx.getPackageName(), 0).versionName);
        } catch (Exception ignored) { }
        Intent battery = ctx.registerReceiver(null, new IntentFilter(Intent.ACTION_BATTERY_CHANGED));
        if (battery != null) {
            int level = battery.getIntExtra(BatteryManager.EXTRA_LEVEL, -1), scale = battery.getIntExtra(BatteryManager.EXTRA_SCALE, 100);
            int plugged = battery.getIntExtra(BatteryManager.EXTRA_PLUGGED, 0);
            if (level >= 0 && scale > 0) r.put("battery", Math.round(level * 100f / scale));
            r.put("charging", plugged != 0);
        }
        r.put("volume", volumePercent());
        r.put("muted", isMuted());
        int b = brightnessPercent();
        if (b >= 0) r.put("brightness", b);
        List<String> active = new ArrayList<>();
        r.put("audioDevices", outputs(active));
        r.put("audioOutput", active.isEmpty() ? "Built-in speaker" : active.get(0));
        boolean owner = isDeviceOwner();
        JSObject caps = new JSObject();
        caps.put("volume", true);
        caps.put("mute", Build.VERSION.SDK_INT >= 23);
        caps.put("volumeLock", true);               // guard restores the level; see DeviceGuard
        caps.put("volumeButtonsBlocked", owner);    // keys are swallowed only while pinned as Device Owner
        caps.put("brightness", true);               // app window brightness always; system brightness when allowed
        caps.put("brightnessLock", owner && Build.VERSION.SDK_INT >= 28);
        caps.put("wake", true);
        caps.put("keepOn", true);
        caps.put("tts", ttsReady);
        caps.put("voices", ttsReady);
        caps.put("battery", battery != null);
        caps.put("audioOutputs", Build.VERSION.SDK_INT >= 23);
        caps.put("kiosk", Build.VERSION.SDK_INT >= 21);
        caps.put("deviceOwner", owner);
        caps.put("bootLaunch", owner);
        r.put("capabilities", caps);
        call.resolve(r);
    }

    @PluginMethod
    public void setVolume(PluginCall call) {
        int level = call.getInt("level", -1);
        if (level < 0) { call.reject("level required"); return; }
        SharedPreferences p = prefs();
        level = VolumeMath.clamp(level, p.getInt("volMin", 0), p.getInt("volMax", 100));
        p.edit().putInt("volTarget", level).apply(); // the guard now holds this level
        JSObject r = new JSObject();
        r.put("volume", applyVolume(level));
        r.put("muted", isMuted());
        call.resolve(r);
    }

    @PluginMethod
    public void setMuted(PluginCall call) {
        boolean mute = Boolean.TRUE.equals(call.getBoolean("muted", false));
        if (Build.VERSION.SDK_INT >= 23) audio.adjustStreamVolume(AudioManager.STREAM_MUSIC, mute ? AudioManager.ADJUST_MUTE : AudioManager.ADJUST_UNMUTE, 0);
        JSObject r = new JSObject();
        r.put("volume", volumePercent());
        r.put("muted", isMuted());
        call.resolve(r);
    }

    /** Window brightness always; the system setting too when Device Owner or "Modify system settings" is granted. */
    void applyBrightness(int percent) {
        Activity a = getActivity();
        if (a != null) a.runOnUiThread(() -> {
            WindowManager.LayoutParams lp = a.getWindow().getAttributes();
            lp.screenBrightness = VolumeMath.toWindowBrightness(percent);
            a.getWindow().setAttributes(lp);
        });
        int sys = VolumeMath.toSystemBrightness(percent);
        try {
            if (isDeviceOwner() && Build.VERSION.SDK_INT >= 28) {
                dpm.setSystemSetting(admin, Settings.System.SCREEN_BRIGHTNESS_MODE, String.valueOf(Settings.System.SCREEN_BRIGHTNESS_MODE_MANUAL));
                dpm.setSystemSetting(admin, Settings.System.SCREEN_BRIGHTNESS, String.valueOf(sys));
            } else if (Build.VERSION.SDK_INT >= 23 && Settings.System.canWrite(getContext())) {
                Settings.System.putInt(getContext().getContentResolver(), Settings.System.SCREEN_BRIGHTNESS_MODE, Settings.System.SCREEN_BRIGHTNESS_MODE_MANUAL);
                Settings.System.putInt(getContext().getContentResolver(), Settings.System.SCREEN_BRIGHTNESS, sys);
            }
        } catch (SecurityException ignored) { /* window brightness still applies */ }
    }

    @PluginMethod
    public void setBrightness(PluginCall call) {
        int level = call.getInt("level", -1);
        if (level < 0) { call.reject("level required"); return; }
        applyBrightness(level);
        main.postDelayed(() -> { JSObject r = new JSObject(); r.put("brightness", brightnessPercent()); call.resolve(r); }, 150);
    }

    @PluginMethod
    public void applyPolicy(PluginCall call) {
        JSObject policy = call.getObject("policy", new JSObject());
        int targetVolume = call.getInt("targetVolume", -1), targetBrightness = call.getInt("targetBrightness", -1);
        List<String> applied = new ArrayList<>(), unsupported = new ArrayList<>();
        JSONObject vol = policy.optJSONObject("volume"), screen = policy.optJSONObject("screen"), kiosk = policy.optJSONObject("kiosk");
        SharedPreferences p = prefs();
        SharedPreferences.Editor e = p.edit().putString("policy", policy.toString());
        if (vol != null && targetVolume >= 0) {
            int min = vol.optInt("min", 0), max = vol.optInt("max", 100);
            boolean hold = vol.optBoolean("lockButtons", false);
            int last = p.getInt("lastTargetVolume", -1);
            e.putInt("volMin", min).putInt("volMax", max).putBoolean("volHold", hold).putInt("volTarget", targetVolume).putInt("lastTargetVolume", targetVolume);
            // Move the volume when the scheduled target changes (or it's being held); otherwise
            // only pull a manual change back inside the allowed range.
            int current = volumePercent();
            int want = (hold || last != targetVolume) ? VolumeMath.clamp(targetVolume, min, max) : VolumeMath.guardLevel(current, targetVolume, min, max, false);
            if (want != current) applyVolume(want);
            if (Build.VERSION.SDK_INT >= 23 && vol.optBoolean("muted", false) != isMuted()) audio.adjustStreamVolume(AudioManager.STREAM_MUSIC, vol.optBoolean("muted", false) ? AudioManager.ADJUST_MUTE : AudioManager.ADJUST_UNMUTE, 0);
            applied.add("volume");
        }
        if (screen != null && targetBrightness >= 0) {
            int last = p.getInt("lastTargetBrightness", -1);
            if (screen.optBoolean("lockBrightness", false) || last != targetBrightness) applyBrightness(targetBrightness);
            e.putInt("lastTargetBrightness", targetBrightness);
            boolean on = screen.optBoolean("alwaysOn", true);
            Activity a = getActivity();
            if (a != null) a.runOnUiThread(() -> { if (on) a.getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON); else a.getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON); });
            applied.add("screen");
            if (screen.optBoolean("lockBrightness", false) && !(isDeviceOwner() && Build.VERSION.SDK_INT >= 28)) unsupported.add("lockBrightness");
        }
        e.apply();
        if (kiosk != null && getActivity() != null) {
            List<String> ks = KioskController.apply(getActivity(), kiosk, vol, screen, p.getLong("kioskExitUntil", 0) > System.currentTimeMillis());
            unsupported.addAll(ks);
            applied.add("kiosk");
        }
        JSObject r = new JSObject();
        r.put("applied", new JSArray(applied));
        r.put("unsupported", new JSArray(unsupported));
        call.resolve(r);
    }

    @PluginMethod
    @SuppressWarnings("deprecation")
    public void wake(PluginCall call) {
        PowerManager pm = (PowerManager) getContext().getSystemService(Context.POWER_SERVICE);
        PowerManager.WakeLock wl = pm.newWakeLock(PowerManager.FULL_WAKE_LOCK | PowerManager.ACQUIRE_CAUSES_WAKEUP | PowerManager.ON_AFTER_RELEASE, "familyhub:wake");
        wl.acquire(5000);
        Activity a = getActivity();
        if (a != null && Build.VERSION.SDK_INT >= 27) a.runOnUiThread(() -> { a.setShowWhenLocked(true); a.setTurnScreenOn(true); });
        call.resolve();
    }

    @PluginMethod
    public void getVoices(PluginCall call) {
        JSArray arr = new JSArray();
        if (ttsReady && Build.VERSION.SDK_INT >= 21 && tts.getVoices() != null) {
            for (Voice v : tts.getVoices()) {
                JSObject o = new JSObject();
                o.put("id", v.getName());
                o.put("name", v.getName());
                o.put("lang", v.getLocale().toLanguageTag());
                arr.put(o);
            }
        }
        JSObject r = new JSObject();
        r.put("voices", arr);
        call.resolve(r);
    }

    /**
     * Speaks an announcement: optional chime, optional temporary volume (restored after),
     * resolves when speech has finished so the server gets real playback status.
     */
    @PluginMethod
    public void speak(PluginCall call) {
        if (!ttsReady) { call.reject("Text-to-speech isn't ready on this tablet"); return; }
        String text = call.getString("text", "");
        String voice = call.getString("voice");
        float rate = call.getFloat("rate", 1f);
        Integer volume = call.getInt("volume");
        boolean chime = Boolean.TRUE.equals(call.getBoolean("chime", true));
        final int before = volumePercent();
        final boolean temp = volume != null;
        // The guard must not fight the temporary level.
        DeviceGuard.get(getContext()).pause(true);
        if (temp) applyVolume(volume);
        Runnable say = () -> {
            tts.setSpeechRate(rate);
            if (voice != null && Build.VERSION.SDK_INT >= 21 && tts.getVoices() != null) {
                for (Voice v : tts.getVoices()) if (v.getName().equals(voice)) { tts.setVoice(v); break; }
            } else tts.setLanguage(Locale.getDefault());
            String id = UUID.randomUUID().toString();
            tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                @Override public void onStart(String u) { }
                @Override public void onDone(String u) { finish(true, null); }
                @Override public void onError(String u) { finish(false, "speech engine error"); }
                private void finish(boolean ok, String err) {
                    boolean restored = false;
                    if (temp) { applyVolume(before); restored = Math.abs(volumePercent() - before) <= 7; }
                    DeviceGuard.get(getContext()).pause(false);
                    JSObject r = new JSObject();
                    r.put("played", ok);
                    r.put("volumeBefore", before);
                    r.put("volumeRestored", restored);
                    if (err != null) r.put("error", err);
                    call.resolve(r);
                }
            });
            Bundle params = new Bundle();
            params.putInt(TextToSpeech.Engine.KEY_PARAM_STREAM, AudioManager.STREAM_MUSIC);
            tts.speak(text, TextToSpeech.QUEUE_FLUSH, params, id);
        };
        if (chime) {
            try { new ToneGenerator(AudioManager.STREAM_MUSIC, 80).startTone(ToneGenerator.TONE_PROP_BEEP2, 350); } catch (RuntimeException ignored) { }
            main.postDelayed(say, 700);
        } else say.run();
    }

    /**
     * Unenrolls the tablet: leaves kiosk mode, lifts every restriction and gives up Device
     * Owner, so the tablet becomes an ordinary tablet again (no factory reset needed).
     */
    @PluginMethod
    public void releaseDeviceOwner(PluginCall call) {
        Activity a = getActivity();
        if (a != null) KioskController.release(a);
        prefs().edit().putBoolean("kioskEnabled", false).apply();
        if (isDeviceOwner()) dpm.clearDeviceOwnerApp(getContext().getPackageName());
        JSObject r = new JSObject();
        r.put("deviceOwner", isDeviceOwner());
        call.resolve(r);
    }

    /**
     * Push-to-talk speech recognition with Android's SpeechRecognizer (the WebView has no Web Speech API).
     * Asks for the microphone permission the first time. Resolves { text } or rejects with a reason.
     * Recognition may use the device's speech service (often Google's servers) unless an offline language pack is installed.
     */
    @PluginMethod
    public void listen(PluginCall call) {
        if (!SpeechRecognizer.isRecognitionAvailable(getContext())) { call.reject("Speech recognition isn't available on this tablet"); return; }
        if (getPermissionState("microphone") != PermissionState.GRANTED) { requestPermissionForAlias("microphone", call, "micPermission"); return; }
        startListening(call);
    }

    @PermissionCallback
    private void micPermission(PluginCall call) {
        if (getPermissionState("microphone") == PermissionState.GRANTED) startListening(call);
        else call.reject("Microphone permission was not granted");
    }

    private void startListening(PluginCall call) {
        main.post(() -> {
            SpeechRecognizer sr = SpeechRecognizer.createSpeechRecognizer(getContext());
            Intent i = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
            i.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
            i.putExtra(RecognizerIntent.EXTRA_LANGUAGE, call.getString("lang", "en-US"));
            i.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1);
            // Never send audio off the device: only use an installed offline language pack.
            i.putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true);
            sr.setRecognitionListener(new RecognitionListener() {
                private boolean done = false;
                private void finish(String text, String error) {
                    if (done) return;
                    done = true;
                    sr.destroy();
                    if (text != null) { JSObject r = new JSObject(); r.put("text", text); call.resolve(r); } else call.reject(error);
                }
                @Override public void onResults(Bundle b) {
                    ArrayList<String> m = b.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
                    if (m != null && !m.isEmpty()) finish(m.get(0), null); else finish(null, "I didn't catch that");
                }
                @Override public void onError(int code) {
                    finish(null, code == SpeechRecognizer.ERROR_NO_MATCH || code == SpeechRecognizer.ERROR_SPEECH_TIMEOUT ? "I didn't catch that"
                        : code == SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS ? "Microphone permission was not granted"
                        : code == SpeechRecognizer.ERROR_NETWORK || code == SpeechRecognizer.ERROR_NETWORK_TIMEOUT || code == SpeechRecognizer.ERROR_LANGUAGE_UNAVAILABLE ? "Install the offline speech pack for this language in Android settings"
                        : "Speech recognition failed (" + code + ")");
                }
                @Override public void onReadyForSpeech(Bundle b) {}
                @Override public void onBeginningOfSpeech() {}
                @Override public void onRmsChanged(float v) {}
                @Override public void onBufferReceived(byte[] b) {}
                @Override public void onEndOfSpeech() {}
                @Override public void onPartialResults(Bundle b) {}
                @Override public void onEvent(int t, Bundle b) {}
            });
            sr.startListening(i);
        });
    }

    /** Small key/value store shared by the web display and the built-in offline page. */
    @PluginMethod
    public void storeGet(PluginCall call) {
        String key = call.getString("key");
        if (key == null || !key.startsWith("fh-") && !key.equals("serverUrl")) { call.reject("invalid key"); return; }
        JSObject r = new JSObject();
        r.put("value", getContext().getSharedPreferences("fh_offline", Context.MODE_PRIVATE).getString(key, null));
        call.resolve(r);
    }

    @PluginMethod
    public void storeSet(PluginCall call) {
        String key = call.getString("key"), value = call.getString("value");
        if (key == null || value == null || (!key.startsWith("fh-") && !key.equals("serverUrl")) || value.length() > 2_000_000) { call.reject("invalid"); return; }
        getContext().getSharedPreferences("fh_offline", Context.MODE_PRIVATE).edit().putString(key, value).apply();
        call.resolve();
    }

    /** Leaves kiosk mode for 30 minutes (admin-authorised in the web app or by a remote command). */
    @PluginMethod
    public void exitKiosk(PluginCall call) {
        prefs().edit().putLong("kioskExitUntil", System.currentTimeMillis() + 30 * 60_000L).apply();
        Activity a = getActivity();
        if (a != null) KioskController.release(a);
        call.resolve();
    }
}
