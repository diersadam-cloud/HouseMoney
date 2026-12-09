package app.familyhub.display;

import static org.junit.Assert.assertEquals;
import org.junit.Test;

public class VolumeMathTest {
    @Test public void percentAndIndexRoundTrip() {
        assertEquals(0, VolumeMath.toIndex(0, 15));
        assertEquals(15, VolumeMath.toIndex(100, 15));
        assertEquals(8, VolumeMath.toIndex(50, 15));
        assertEquals(15, VolumeMath.toIndex(140, 15));
        assertEquals(53, VolumeMath.toPercent(8, 15));
        assertEquals(0, VolumeMath.toIndex(50, 0));
    }

    @Test public void guardHoldsOrClampsTheVolume() {
        // Hold on: a child turning it up to 100 goes back to the configured 40.
        assertEquals(40, VolumeMath.guardLevel(100, 40, 10, 70, true));
        // Hold off: changes are kept, but never outside 10–70.
        assertEquals(55, VolumeMath.guardLevel(55, 40, 10, 70, false));
        assertEquals(70, VolumeMath.guardLevel(95, 40, 10, 70, false));
        assertEquals(10, VolumeMath.guardLevel(0, 40, 10, 70, false));
        // Target outside the range is clamped too.
        assertEquals(70, VolumeMath.guardLevel(20, 90, 10, 70, true));
    }

    @Test public void brightnessConversions() {
        assertEquals(255, VolumeMath.toSystemBrightness(100));
        assertEquals(1, VolumeMath.toSystemBrightness(0));
        assertEquals(50, VolumeMath.fromSystemBrightness(128));
        assertEquals(0.01f, VolumeMath.toWindowBrightness(0), 0.0001f);
        assertEquals(0.7f, VolumeMath.toWindowBrightness(70), 0.0001f);
    }
}
