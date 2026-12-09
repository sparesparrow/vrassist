package cz.sparesparrow.vrassist;

import java.io.ByteArrayOutputStream;

/** Mono 16-bit PCM → WAV bytes (what the gateway forwards to ElevenLabs Scribe as audio/wav). */
public final class Wav {
    private Wav() {}

    public static byte[] encode(short[] pcm, int n, int sampleRate) {
        int dataLen = n * 2;
        ByteArrayOutputStream out = new ByteArrayOutputStream(44 + dataLen);
        writeAscii(out, "RIFF");
        writeInt(out, 36 + dataLen);
        writeAscii(out, "WAVE");
        writeAscii(out, "fmt ");
        writeInt(out, 16);              // PCM chunk size
        writeShort(out, 1);             // PCM
        writeShort(out, 1);             // mono
        writeInt(out, sampleRate);
        writeInt(out, sampleRate * 2);  // byte rate
        writeShort(out, 2);             // block align
        writeShort(out, 16);            // bits per sample
        writeAscii(out, "data");
        writeInt(out, dataLen);
        for (int i = 0; i < n; i++) writeShort(out, pcm[i]);
        return out.toByteArray();
    }

    private static void writeAscii(ByteArrayOutputStream o, String s) {
        for (int i = 0; i < s.length(); i++) o.write(s.charAt(i));
    }

    private static void writeInt(ByteArrayOutputStream o, int v) {
        o.write(v & 0xff); o.write((v >> 8) & 0xff); o.write((v >> 16) & 0xff); o.write((v >> 24) & 0xff);
    }

    private static void writeShort(ByteArrayOutputStream o, int v) {
        o.write(v & 0xff); o.write((v >> 8) & 0xff);
    }
}
