package cz.sparesparrow.vrassist;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ServiceInfo;
import android.media.AudioAttributes;
import android.media.AudioFormat;
import android.media.AudioRecord;
import android.media.MediaPlayer;
import android.media.MediaRecorder;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.util.Log;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Foreground service (type microphone) that owns the headset mic.
 *
 * Phases: idle → listening (hands-free, waiting for speech) → recording → thinking (gateway turn)
 * → speaking (reply mp3) → back to listening or idle. The mic is closed while thinking/speaking so
 * the reply is never recorded as the next question.
 */
public class VoiceService extends Service {
    public static final String ACTION_START = "start";
    public static final String ACTION_TALK = "talk";          // record one question now
    public static final String ACTION_SEND = "send";          // end the recording and send it
    public static final String ACTION_HANDSFREE = "handsfree"; // toggle hands-free listening
    public static final String ACTION_NEW = "new";            // next question opens a new conversation
    public static final String ACTION_STOP = "stop";          // cancel the current turn
    public static final String ACTION_QUIT = "quit";
    public static final String ACTION_TEXT = "text";          // extra "text": typed question

    public static final String PREFS = "vrassist";
    private static final String TAG = "VRAssist";
    private static final String CHANNEL = "voice";
    private static final int NOTE_ID = 1;
    private static final int RATE = 16000;
    private static final int FRAME = RATE / 50;               // 20 ms
    private static final int PREROLL_FRAMES = 15;              // 300 ms kept before speech starts
    private static final int MAX_SAMPLES = RATE * 31;

    public interface Listener {
        void onPhase(String phase, String message);
        void onExchange(String heard, String reply);
        void onLevel(float level);
    }

    private static volatile Listener listener;
    private static volatile String phase = "idle";
    private static volatile boolean handsFree;
    private static volatile boolean running;

    public static void setListener(Listener l) { listener = l; }
    public static String phase() { return phase; }
    public static boolean handsFree() { return handsFree; }
    public static boolean running() { return running; }

    private final Handler main = new Handler(Looper.getMainLooper());
    private final ExecutorService net = Executors.newSingleThreadExecutor();
    private Thread captureThread;
    private volatile boolean capturing, sendNow, cancel, forceRecord;
    private volatile boolean newConversation;
    private volatile int turnId;
    private MediaPlayer player;
    private PowerManager.WakeLock wake;

    @Override public IBinder onBind(Intent i) { return null; }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String action = intent == null ? ACTION_START : String.valueOf(intent.getAction());
        if (!running) startInForeground();
        switch (action) {
            case ACTION_TALK:
                if (phase.equals("recording")) sendNow = true;
                else if (phase.equals("idle") || phase.equals("listening")) startCapture(true);
                else if (phase.equals("speaking")) { stopPlayback(); startCapture(true); }
                break;
            case ACTION_SEND: sendNow = true; break;
            case ACTION_HANDSFREE:
                handsFree = !handsFree;
                setWake(handsFree);
                if (handsFree && phase.equals("idle")) startCapture(false);
                if (!handsFree && phase.equals("listening")) stopCapture("idle", null);
                updateNotification();
                emitPhase(phase, null);
                break;
            case ACTION_NEW: newConversation = true; emitPhase(phase, "Další otázka začne novou konverzaci."); break;
            case ACTION_STOP: cancelTurn(); break;
            case ACTION_TEXT:
                String t = intent.getStringExtra("text");
                if (t != null && !t.trim().isEmpty() && !phase.equals("thinking")) {
                    turnId++;
                    stopCapture("thinking", null);
                    stopPlayback();
                    runTurn(null, t.trim());
                }
                break;
            case ACTION_QUIT: stopSelf(); break;
            default: emitPhase(phase, null);
        }
        return START_NOT_STICKY;
    }

    // -- foreground + notification ------------------------------------------
    private void startInForeground() {
        NotificationManager nm = getSystemService(NotificationManager.class);
        nm.createNotificationChannel(new NotificationChannel(CHANNEL, "Hlasový asistent", NotificationManager.IMPORTANCE_LOW));
        Notification n = buildNotification();
        if (Build.VERSION.SDK_INT >= 29) startForeground(NOTE_ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE);
        else startForeground(NOTE_ID, n);
        running = true;
    }

    private Notification buildNotification() {
        String text = phaseLabel(phase) + (handsFree ? " · handsfree" : "");
        return new Notification.Builder(this, CHANNEL)
                .setSmallIcon(R.drawable.ic_launcher)
                .setContentTitle("VR Assist")
                .setContentText(text)
                .setOngoing(true)
                .setContentIntent(PendingIntent.getActivity(this, 0, new Intent(this, MainActivity.class), PendingIntent.FLAG_IMMUTABLE))
                .addAction(new Notification.Action.Builder(null, phase.equals("recording") ? "Odeslat" : "Mluvit", pending(ACTION_TALK, 1)).build())
                .addAction(new Notification.Action.Builder(null, handsFree ? "Handsfree vyp." : "Handsfree", pending(ACTION_HANDSFREE, 2)).build())
                .addAction(new Notification.Action.Builder(null, "Ukončit", pending(ACTION_QUIT, 3)).build())
                .build();
    }

    private PendingIntent pending(String action, int code) {
        Intent i = new Intent(this, VoiceService.class).setAction(action);
        return PendingIntent.getService(this, code, i, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    private void updateNotification() {
        if (running) getSystemService(NotificationManager.class).notify(NOTE_ID, buildNotification());
    }

    static String phaseLabel(String p) {
        switch (p) {
            case "listening": return "Poslouchám…";
            case "recording": return "Nahrávám…";
            case "thinking": return "Přemýšlím…";
            case "speaking": return "Odpovídám…";
            default: return "Připraven";
        }
    }

    private void emitPhase(String p, String msg) {
        phase = p;
        main.post(() -> {
            updateNotification();
            Listener l = listener;
            if (l != null) l.onPhase(p, msg);
        });
    }

    private void setWake(boolean on) {
        if (on && wake == null) {
            wake = getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "vrassist:handsfree");
            wake.acquire(4 * 60 * 60 * 1000L);
        } else if (!on && wake != null) {
            if (wake.isHeld()) wake.release();
            wake = null;
        }
    }

    // -- capture --------------------------------------------------------------
    private void startCapture(boolean direct) {
        if (capturing) { if (direct) forceRecord = true; return; }
        capturing = true;
        sendNow = false;
        forceRecord = false;
        cancel = false;
        final int myTurn = ++turnId;
        emitPhase(direct ? "recording" : "listening", null);
        captureThread = new Thread(() -> captureLoop(direct, myTurn), "vrassist-mic");
        captureThread.start();
    }

    private void stopCapture(String nextPhase, String msg) {
        capturing = false;
        if (nextPhase != null) emitPhase(nextPhase, msg);
    }

    @SuppressWarnings("MissingPermission")
    private void captureLoop(boolean direct, int myTurn) {
        int minBuf = AudioRecord.getMinBufferSize(RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT);
        AudioRecord rec;
        try {
            rec = new AudioRecord(MediaRecorder.AudioSource.VOICE_RECOGNITION, RATE, AudioFormat.CHANNEL_IN_MONO,
                    AudioFormat.ENCODING_PCM_16BIT, Math.max(minBuf, FRAME * 8));
            rec.startRecording();
        } catch (Exception e) {
            Log.e(TAG, "mic", e);
            capturing = false;
            emitPhase("idle", "Mikrofon nejde otevřít: " + e.getMessage());
            return;
        }
        Vad vad = new Vad(RATE);
        short[] frame = new short[FRAME];
        short[] pre = new short[FRAME * PREROLL_FRAMES];
        int preLen = 0;
        short[] buf = new short[MAX_SAMPLES];
        int len = 0;
        boolean recording = direct;
        long lastLevel = 0;
        try {
            while (capturing && !cancel) {
                int n = rec.read(frame, 0, FRAME);
                if (n <= 0) continue;
                Vad.Event ev = vad.feed(frame, n);
                long now = System.currentTimeMillis();
                if (now - lastLevel > 60) {
                    lastLevel = now;
                    float lv = (float) Math.min(1.0, vad.level() * 8);
                    main.post(() -> { Listener l = listener; if (l != null) l.onLevel(lv); });
                }
                if (!recording) {
                    // keep a short pre-roll so the first syllable is not cut off
                    if (preLen + n > pre.length) {
                        int drop = preLen + n - pre.length;
                        System.arraycopy(pre, drop, pre, 0, preLen - drop);
                        preLen -= drop;
                    }
                    System.arraycopy(frame, 0, pre, preLen, n);
                    preLen += n;
                    if (ev == Vad.Event.SPEECH_START || forceRecord) {
                        forceRecord = false;
                        recording = true;
                        System.arraycopy(pre, 0, buf, 0, preLen);
                        len = preLen;
                        emitPhase("recording", null);
                    }
                    continue;
                }
                int room = Math.min(n, MAX_SAMPLES - len);
                System.arraycopy(frame, 0, buf, len, room);
                len += room;
                boolean end = sendNow || ev == Vad.Event.SPEECH_END || ev == Vad.Event.TOO_LONG || len >= MAX_SAMPLES;
                if (end) break;
            }
        } finally {
            try { rec.stop(); } catch (Exception ignored) {}
            rec.release();
        }
        capturing = false;
        if (cancel || myTurn != turnId) return;   // cancelTurn / a typed question took over
        if (!recording || len < RATE / 3) { rearm(null); return; }
        byte[] wav = Wav.encode(buf, len, RATE);
        emitPhase("thinking", null);
        runTurn(wav, null);
    }

    private void rearm(String msg) {
        if (handsFree) { emitPhase("idle", msg); startCapture(false); }
        else emitPhase("idle", msg);
    }

    // -- turn -------------------------------------------------------------------
    private void runTurn(byte[] wav, String text) {
        final int myTurn = turnId;
        final boolean fresh = newConversation;
        net.execute(() -> {
            SharedPreferences p = getSharedPreferences(PREFS, Context.MODE_PRIVATE);
            GatewayClient gw = new GatewayClient(p.getString("url", ""), p.getString("token", ""));
            if (!gw.configured()) { main.post(() -> rearm("Nastav adresu brány a token.")); return; }
            emitPhase("thinking", null);
            GatewayClient.Result r = wav != null ? gw.turn(wav, fresh) : gw.text(text, fresh);
            if (cancel || myTurn != turnId) return;
            if (!r.ok()) {
                String why = r.code == 503 ? "Asistent je zaneprázdněný." : r.code == 401 ? "Neplatný token." :
                        r.code == -1 ? "Brána nedostupná: " + r.error : "Chyba " + r.code + ": " + r.error;
                main.post(() -> rearm(why));
                return;
            }
            if (fresh) newConversation = false;
            String heard = text != null ? text : r.heard;
            main.post(() -> { Listener l = listener; if (l != null) l.onExchange(heard, r.reply); });
            File f = new File(getCacheDir(), "reply.mp3");
            try (FileOutputStream o = new FileOutputStream(f)) { o.write(r.audio); }
            catch (IOException e) { main.post(() -> rearm("Nelze uložit odpověď.")); return; }
            main.post(() -> play(f, myTurn));
        });
    }

    private void play(File f, int myTurn) {
        stopPlayback();
        if (myTurn != turnId) return;
        try {
            player = new MediaPlayer();
            player.setAudioAttributes(new AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_ASSISTANT)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build());
            player.setDataSource(f.getAbsolutePath());
            player.setOnCompletionListener(mp -> { stopPlayback(); if (myTurn == turnId) rearm(null); });
            player.setOnErrorListener((mp, w, e) -> { stopPlayback(); rearm("Přehrání selhalo."); return true; });
            player.prepare();
            player.start();
            emitPhase("speaking", null);
        } catch (IOException e) {
            stopPlayback();
            rearm("Přehrání selhalo.");
        }
    }

    private void stopPlayback() {
        if (player != null) {
            try { player.stop(); } catch (Exception ignored) {}
            player.release();
            player = null;
        }
    }

    private void cancelTurn() {
        cancel = true;
        turnId++;
        capturing = false;
        stopPlayback();
        net.execute(() -> {
            SharedPreferences p = getSharedPreferences(PREFS, Context.MODE_PRIVATE);
            new GatewayClient(p.getString("url", ""), p.getString("token", "")).stop();
        });
        main.postDelayed(() -> { cancel = false; rearm("Zastaveno."); }, 300);
    }

    @Override
    public void onDestroy() {
        capturing = false;
        cancel = true;
        handsFree = false;
        running = false;
        setWake(false);
        stopPlayback();
        net.shutdownNow();
        phase = "idle";
        Listener l = listener;
        if (l != null) l.onPhase("idle", "Služba ukončena.");
        super.onDestroy();
    }
}
