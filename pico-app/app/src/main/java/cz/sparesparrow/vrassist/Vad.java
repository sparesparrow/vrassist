package cz.sparesparrow.vrassist;

/**
 * Energy voice-activity detector on 16-bit PCM frames. Same thresholds as android-assistant's
 * audio.env (VA_REC_SILENCE "silence 1 0.1 2% 1 1.3 2%"): speech starts after 100 ms above 2 %
 * of full scale and ends after 1.3 s below it. Pure Java so it is unit-tested off-device.
 */
public final class Vad {
    public enum Event { NONE, SPEECH_START, SPEECH_END, TOO_LONG }

    private final int sampleRate;
    private final double threshold;   // RMS as a fraction of full scale
    private final int startMs, stopMs, minMs, maxMs;

    private boolean inSpeech;
    private int aboveMs, belowMs, speechMs;
    private double lastLevel;

    public Vad(int sampleRate) { this(sampleRate, 0.02, 100, 1300, 400, 30000); }

    public Vad(int sampleRate, double threshold, int startMs, int stopMs, int minMs, int maxMs) {
        this.sampleRate = sampleRate;
        this.threshold = threshold;
        this.startMs = startMs;
        this.stopMs = stopMs;
        this.minMs = minMs;
        this.maxMs = maxMs;
    }

    public static double rms(short[] pcm, int n) {
        if (n <= 0) return 0;
        double sum = 0;
        for (int i = 0; i < n; i++) { double v = pcm[i] / 32768.0; sum += v * v; }
        return Math.sqrt(sum / n);
    }

    public double level() { return lastLevel; }
    public boolean inSpeech() { return inSpeech; }
    public int speechMs() { return speechMs; }

    public void reset() { inSpeech = false; aboveMs = belowMs = speechMs = 0; }

    /** Feed one frame; returns what changed. */
    public Event feed(short[] pcm, int n) {
        int ms = (int) Math.round(n * 1000.0 / sampleRate);
        lastLevel = rms(pcm, n);
        boolean loud = lastLevel > threshold;
        if (!inSpeech) {
            aboveMs = loud ? aboveMs + ms : 0;
            if (aboveMs >= startMs) {
                inSpeech = true;
                speechMs = aboveMs;
                belowMs = 0;
                return Event.SPEECH_START;
            }
            return Event.NONE;
        }
        speechMs += ms;
        belowMs = loud ? 0 : belowMs + ms;
        if (speechMs >= maxMs) { inSpeech = false; return Event.TOO_LONG; }
        if (belowMs >= stopMs && speechMs >= minMs) { inSpeech = false; return Event.SPEECH_END; }
        return Event.NONE;
    }
}
