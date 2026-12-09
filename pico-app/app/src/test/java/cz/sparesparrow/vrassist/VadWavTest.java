package cz.sparesparrow.vrassist;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

public class VadWavTest {
    private static short[] tone(int n, double amp) {
        short[] s = new short[n];
        for (int i = 0; i < n; i++) s[i] = (short) (Math.sin(i * 0.2) * amp * 32767);
        return s;
    }

    private static Vad.Event feedMs(Vad v, int ms, double amp) {
        Vad.Event last = Vad.Event.NONE;
        short[] f = tone(320, amp);  // 20 ms at 16 kHz
        for (int t = 0; t < ms; t += 20) {
            Vad.Event e = v.feed(f, f.length);
            if (e != Vad.Event.NONE) last = e;
        }
        return last;
    }

    @Test public void quietNeverStarts() {
        Vad v = new Vad(16000);
        assertEquals(Vad.Event.NONE, feedMs(v, 2000, 0.005));
    }

    @Test public void speechStartsAfter100msAndEndsAfter1300msSilence() {
        Vad v = new Vad(16000);
        assertEquals(Vad.Event.NONE, feedMs(v, 80, 0.3));
        assertEquals(Vad.Event.SPEECH_START, feedMs(v, 40, 0.3));
        feedMs(v, 600, 0.3);
        assertEquals(Vad.Event.NONE, feedMs(v, 1200, 0.0));
        assertEquals(Vad.Event.SPEECH_END, feedMs(v, 120, 0.0));
    }

    @Test public void shortPauseDoesNotEndSpeech() {
        Vad v = new Vad(16000);
        feedMs(v, 200, 0.3);
        feedMs(v, 800, 0.0);
        assertEquals(Vad.Event.NONE, feedMs(v, 400, 0.3));
        assertTrue(v.inSpeech());
    }

    @Test public void tooLongCutsAt30s() {
        Vad v = new Vad(16000);
        feedMs(v, 120, 0.3);
        short[] f = tone(320, 0.3);
        int ms = 120;
        Vad.Event e = Vad.Event.NONE;
        while (e == Vad.Event.NONE && ms < 40000) { e = v.feed(f, f.length); ms += 20; }
        assertEquals(Vad.Event.TOO_LONG, e);
        assertTrue(ms >= 30000 && ms <= 30100);
    }

    @Test public void wavHeader() {
        byte[] w = Wav.encode(new short[]{1, -1, 300}, 3, 16000);
        assertEquals(44 + 6, w.length);
        assertEquals("RIFF", new String(w, 0, 4));
        assertEquals("WAVE", new String(w, 8, 4));
        assertEquals(16000, (w[24] & 0xff) | (w[25] & 0xff) << 8 | (w[26] & 0xff) << 16);
        assertEquals(6, w[40]);
        assertEquals((byte) 0xff, w[46]); // -1 little endian
    }

    @Test public void jsonEscaping() {
        assertEquals("\"a\\\"b\\\\c\\nd\"", GatewayClient.jsonString("a\"b\\c\nd"));
    }

    @Test public void headerDecoding() {
        assertEquals("Je čtvrt na tři.", GatewayClient.decode("Je %C4%8Dtvrt na t%C5%99i."));
        assertEquals("1+1", GatewayClient.decode("1+1"));
    }
}
