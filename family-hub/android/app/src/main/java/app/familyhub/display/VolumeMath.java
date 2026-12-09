package app.familyhub.display;

/** Pure volume/brightness arithmetic, unit-tested on the JVM (VolumeMathTest). */
public final class VolumeMath {
    private VolumeMath() {}

    public static int clamp(int v, int lo, int hi) {
        return Math.max(lo, Math.min(hi, v));
    }

    /** Percent (0–100) to a stream index (0–max), rounding to the nearest step. */
    public static int toIndex(int percent, int maxIndex) {
        if (maxIndex <= 0) return 0;
        return clamp(Math.round(clamp(percent, 0, 100) * maxIndex / 100f), 0, maxIndex);
    }

    /** Stream index to percent. */
    public static int toPercent(int index, int maxIndex) {
        if (maxIndex <= 0) return 0;
        return clamp(Math.round(index * 100f / maxIndex), 0, 100);
    }

    /**
     * The level the guard restores after someone changes the volume on the tablet:
     * with "hold this volume" on, always the target; otherwise the change is kept but
     * pulled back inside the allowed range.
     */
    public static int guardLevel(int currentPercent, int targetPercent, int minPercent, int maxPercent, boolean hold) {
        int lo = Math.min(minPercent, maxPercent);
        return hold ? clamp(targetPercent, lo, maxPercent) : clamp(currentPercent, lo, maxPercent);
    }

    /** Brightness percent to Android's 0–255 system setting. */
    public static int toSystemBrightness(int percent) {
        return clamp(Math.round(clamp(percent, 0, 100) * 255f / 100f), 1, 255);
    }

    public static int fromSystemBrightness(int value) {
        return clamp(Math.round(value * 100f / 255f), 0, 100);
    }

    /** Window brightness (0.01–1.0; never 0, which some devices treat as "screen off"). */
    public static float toWindowBrightness(int percent) {
        return Math.max(0.01f, clamp(percent, 0, 100) / 100f);
    }
}
