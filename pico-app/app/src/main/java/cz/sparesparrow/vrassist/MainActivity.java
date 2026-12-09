package cz.sparesparrow.vrassist;

import android.Manifest;
import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Bundle;
import android.text.InputType;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

/**
 * Panel UI. Settings can also be pushed over adb, no typing in VR needed:
 *   adb shell am start -n cz.sparesparrow.vrassist/.MainActivity \
 *     --es url https://phone.tailnet-name.ts.net --es token "$(cat ~/.config/vrassist/pico-token)"
 */
public class MainActivity extends Activity implements VoiceService.Listener {
    private static final int BG = Color.rgb(6, 18, 15), PANEL = Color.rgb(13, 31, 27), INK = Color.rgb(231, 239, 236),
            MUTE = Color.rgb(157, 176, 170), LIME = Color.rgb(230, 245, 200), MINT = Color.rgb(143, 227, 200),
            CORAL = Color.rgb(255, 111, 89);

    private Button talk, hands;
    private TextView phaseText, log;
    private EditText url, token, ask;
    private LinearLayout settings;
    private ScrollView logScroll;

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        buildUi();
        applyIntent(getIntent());
        requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO, Manifest.permission.POST_NOTIFICATIONS}, 1);
    }

    @Override
    protected void onNewIntent(Intent i) {
        super.onNewIntent(i);
        applyIntent(i);
    }

    private void applyIntent(Intent i) {
        if (i == null) return;
        String u = i.getStringExtra("url"), t = i.getStringExtra("token");
        if (u != null || t != null) {
            SharedPreferences.Editor e = prefs().edit();
            if (u != null) e.putString("url", u.trim());
            if (t != null) e.putString("token", t.trim());
            e.apply();
            loadSettings();
            phaseText.setText("Nastavení uloženo z adb.");
        }
    }

    private SharedPreferences prefs() { return getSharedPreferences(VoiceService.PREFS, Context.MODE_PRIVATE); }

    @Override
    protected void onResume() {
        super.onResume();
        VoiceService.setListener(this);
        // Android 14: a microphone foreground service may only start while we are visible.
        if (hasMic()) send(VoiceService.ACTION_START);
        onPhase(VoiceService.phase(), null);
        loadSettings();
    }

    @Override
    protected void onPause() {
        VoiceService.setListener(null);
        super.onPause();
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] p, int[] r) {
        if (hasMic()) send(VoiceService.ACTION_START);
        else phaseText.setText("Bez povolení mikrofonu to nepůjde. Povol ho v Nastavení → Aplikace.");
    }

    private boolean hasMic() { return checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED; }

    private void send(String action) {
        startForegroundService(new Intent(this, VoiceService.class).setAction(action));
    }

    // -- listener ---------------------------------------------------------------
    @Override
    public void onPhase(String phase, String message) {
        if (phaseText == null) return;
        phaseText.setText(message != null ? message : VoiceService.phaseLabel(phase)
                + (VoiceService.handsFree() && phase.equals("idle") ? "" : ""));
        talk.setText(phase.equals("recording") ? "Odeslat" : phase.equals("speaking") ? "Přerušit" : phase.equals("thinking") ? "…" : "Mluvit");
        int c = phase.equals("recording") ? CORAL : phase.equals("speaking") ? MINT : phase.equals("listening") ? Color.rgb(23, 61, 53) : Color.rgb(16, 48, 42);
        ((GradientDrawable) talk.getBackground()).setColor(c);
        talk.setTextColor(phase.equals("recording") || phase.equals("speaking") ? BG : LIME);
        hands.setText(VoiceService.handsFree() ? "Handsfree: zapnuto" : "Handsfree: vypnuto");
        ((GradientDrawable) hands.getBackground()).setColor(VoiceService.handsFree() ? LIME : Color.rgb(18, 48, 42));
        hands.setTextColor(VoiceService.handsFree() ? BG : INK);
    }

    @Override
    public void onExchange(String heard, String reply) {
        log.append((log.length() > 0 ? "\n\n" : "") + "› " + (heard.isEmpty() ? "(nerozuměl jsem)" : heard) + "\n" + reply);
        logScroll.post(() -> logScroll.fullScroll(View.FOCUS_DOWN));
    }

    @Override
    public void onLevel(float level) {
        if (talk != null) { talk.setScaleX(1f + level * 0.08f); talk.setScaleY(1f + level * 0.08f); }
    }

    // -- UI -----------------------------------------------------------------------
    private void loadSettings() {
        if (url == null) return;
        url.setText(prefs().getString("url", ""));
        token.setText(prefs().getString("token", ""));
        boolean ok = new GatewayClient(url.getText().toString(), token.getText().toString()).configured();
        settings.setVisibility(ok ? View.GONE : View.VISIBLE);
    }

    private void buildUi() {
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.HORIZONTAL);
        root.setBackgroundColor(BG);
        root.setPadding(dp(24), dp(24), dp(24), dp(24));

        LinearLayout left = column();
        left.setGravity(Gravity.CENTER);
        left.setBackground(round(PANEL, 20));
        left.setPadding(dp(20), dp(20), dp(20), dp(20));
        TextView title = text("VR Assist", 26, INK);
        title.setTypeface(Typeface.DEFAULT_BOLD);
        left.addView(title);

        talk = new Button(this);
        talk.setText("Mluvit");
        talk.setTextSize(24);
        talk.setAllCaps(false);
        GradientDrawable circle = new GradientDrawable();
        circle.setShape(GradientDrawable.OVAL);
        circle.setColor(Color.rgb(16, 48, 42));
        circle.setStroke(dp(4), MINT);
        talk.setBackground(circle);
        talk.setTextColor(LIME);
        LinearLayout.LayoutParams tp = new LinearLayout.LayoutParams(dp(220), dp(220));
        tp.setMargins(0, dp(20), 0, dp(16));
        left.addView(talk, tp);
        talk.setOnClickListener(v -> {
            if (!hasMic()) { requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, 1); return; }
            send(VoiceService.ACTION_TALK);
        });

        phaseText = text("Připraven", 18, MUTE);
        phaseText.setGravity(Gravity.CENTER);
        left.addView(phaseText);

        LinearLayout row = new LinearLayout(this);
        row.setGravity(Gravity.CENTER);
        hands = button("Handsfree: vypnuto", v -> send(VoiceService.ACTION_HANDSFREE));
        row.addView(hands);
        row.addView(button("Nová konverzace", v -> { send(VoiceService.ACTION_NEW); log.setText(""); }));
        row.addView(button("Stop", v -> send(VoiceService.ACTION_STOP)));
        LinearLayout.LayoutParams rp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        rp.topMargin = dp(16);
        left.addView(row, rp);

        LinearLayout right = column();
        right.setPadding(dp(24), 0, 0, 0);

        settings = column();
        settings.setBackground(round(PANEL, 16));
        settings.setPadding(dp(16), dp(16), dp(16), dp(16));
        settings.addView(text("Brána (https://telefon.tailnet.ts.net) a token", 16, MUTE));
        url = field("https://", InputType.TYPE_TEXT_VARIATION_URI);
        token = field("token (min. 32 znaků)", InputType.TYPE_TEXT_VARIATION_PASSWORD | InputType.TYPE_CLASS_TEXT);
        settings.addView(url);
        settings.addView(token);
        settings.addView(button("Uložit", v -> {
            prefs().edit().putString("url", url.getText().toString().trim()).putString("token", token.getText().toString().trim()).apply();
            loadSettings();
            phaseText.setText(new GatewayClient(url.getText().toString(), token.getText().toString()).configured()
                    ? "Uloženo." : "Adresa musí začínat http(s):// a token mít aspoň 32 znaků.");
        }));
        right.addView(settings);

        log = text("", 18, INK);
        log.setTextIsSelectable(true);
        logScroll = new ScrollView(this);
        logScroll.setBackground(round(PANEL, 16));
        logScroll.setPadding(dp(16), dp(12), dp(16), dp(12));
        logScroll.addView(log);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f);
        lp.topMargin = dp(12);
        right.addView(logScroll, lp);

        LinearLayout askRow = new LinearLayout(this);
        ask = field("Nebo napiš otázku…", InputType.TYPE_CLASS_TEXT);
        askRow.addView(ask, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        askRow.addView(button("Poslat", v -> {
            String q = ask.getText().toString().trim();
            if (q.isEmpty()) return;
            ask.setText("");
            startForegroundService(new Intent(this, VoiceService.class).setAction(VoiceService.ACTION_TEXT).putExtra("text", q));
        }));
        LinearLayout.LayoutParams ap = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        ap.topMargin = dp(12);
        right.addView(askRow, ap);

        root.addView(left, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.MATCH_PARENT, 1f));
        root.addView(right, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.MATCH_PARENT, 1.3f));
        setContentView(root);
    }

    private LinearLayout column() {
        LinearLayout l = new LinearLayout(this);
        l.setOrientation(LinearLayout.VERTICAL);
        return l;
    }

    private TextView text(String s, int sp, int color) {
        TextView t = new TextView(this);
        t.setText(s);
        t.setTextSize(sp);
        t.setTextColor(color);
        return t;
    }

    private Button button(String s, View.OnClickListener l) {
        Button b = new Button(this);
        b.setText(s);
        b.setAllCaps(false);
        b.setTextSize(17);
        b.setTextColor(INK);
        b.setBackground(round(Color.rgb(18, 48, 42), 14));
        b.setMinHeight(dp(56));
        b.setPadding(dp(18), 0, dp(18), 0);
        b.setOnClickListener(l);
        LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, dp(56));
        p.setMargins(dp(6), dp(6), dp(6), dp(6));
        b.setLayoutParams(p);
        return b;
    }

    private EditText field(String hint, int type) {
        EditText e = new EditText(this);
        e.setHint(hint);
        e.setInputType(type);
        e.setTextColor(INK);
        e.setHintTextColor(MUTE);
        e.setTextSize(17);
        e.setSingleLine(true);
        e.setBackground(round(Color.rgb(10, 26, 22), 12));
        e.setPadding(dp(14), dp(12), dp(14), dp(12));
        LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        p.topMargin = dp(8);
        e.setLayoutParams(p);
        return e;
    }

    private GradientDrawable round(int color, int radiusDp) {
        GradientDrawable d = new GradientDrawable();
        d.setColor(color);
        d.setCornerRadius(dp(radiusDp));
        return d;
    }

    private int dp(int v) { return Math.round(v * getResources().getDisplayMetrics().density); }
}
