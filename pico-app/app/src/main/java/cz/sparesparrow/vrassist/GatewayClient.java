package cz.sparesparrow.vrassist;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;

/** HTTP client for vrassist/gateway/pico_gateway.py. Blocking; call it off the main thread. */
public final class GatewayClient {
    public static final class Result {
        public int code;
        public byte[] audio;
        public String heard = "", reply = "", error = "";
        public boolean ok() { return code == 200 && audio != null && audio.length > 0; }
    }

    private final String base;
    private final String token;

    public GatewayClient(String baseUrl, String token) {
        String b = baseUrl == null ? "" : baseUrl.trim();
        while (b.endsWith("/")) b = b.substring(0, b.length() - 1);
        this.base = b;
        this.token = token == null ? "" : token.trim();
    }

    public boolean configured() { return base.startsWith("http") && token.length() >= 32; }

    public Result turn(byte[] wav, boolean newConversation) {
        return post("/v1/turn" + (newConversation ? "?new=1" : ""), "audio/wav", wav, 330_000);
    }

    public Result text(String text, boolean newConversation) {
        String json = "{\"text\":" + jsonString(text) + ",\"new\":" + newConversation + "}";
        return post("/v1/text", "application/json", json.getBytes(StandardCharsets.UTF_8), 330_000);
    }

    public Result stop() { return post("/v1/stop", "application/json", new byte[0], 15_000); }

    public Result status() {
        Result r = new Result();
        try {
            HttpURLConnection c = open("/v1/status", 10_000);
            c.setRequestMethod("GET");
            r.code = c.getResponseCode();
            byte[] body = readAll(r.code < 400 ? c.getInputStream() : c.getErrorStream());
            if (r.code == 200) r.reply = new String(body, StandardCharsets.UTF_8);
            else r.error = new String(body, StandardCharsets.UTF_8).trim();
            c.disconnect();
        } catch (IOException e) {
            r.code = -1;
            r.error = e.getClass().getSimpleName() + ": " + e.getMessage();
        }
        return r;
    }

    private Result post(String path, String ctype, byte[] body, int readTimeout) {
        Result r = new Result();
        try {
            HttpURLConnection c = open(path, readTimeout);
            c.setRequestMethod("POST");
            c.setDoOutput(true);
            c.setRequestProperty("Content-Type", ctype);
            c.setFixedLengthStreamingMode(body.length);
            try (OutputStream o = c.getOutputStream()) { o.write(body); }
            r.code = c.getResponseCode();
            if (r.code == 200) {
                r.audio = readAll(c.getInputStream());
                r.heard = decode(c.getHeaderField("X-Heard"));
                r.reply = decode(c.getHeaderField("X-Reply"));
            } else {
                InputStream es = c.getErrorStream();
                r.error = es == null ? ("HTTP " + r.code) : new String(readAll(es), StandardCharsets.UTF_8).trim();
            }
            c.disconnect();
        } catch (IOException e) {
            r.code = -1;
            r.error = e.getClass().getSimpleName() + ": " + e.getMessage();
        }
        return r;
    }

    private HttpURLConnection open(String path, int readTimeout) throws IOException {
        HttpURLConnection c = (HttpURLConnection) new URL(base + path).openConnection();
        c.setConnectTimeout(10_000);
        c.setReadTimeout(readTimeout);
        c.setRequestProperty("Authorization", "Bearer " + token);
        c.setUseCaches(false);
        return c;
    }

    static String decode(String v) {
        if (v == null) return "";
        try { return URLDecoder.decode(v.replace("+", "%2B"), "UTF-8"); }
        catch (Exception e) { return v; }
    }

    static String jsonString(String s) {
        StringBuilder b = new StringBuilder("\"");
        for (char ch : s.toCharArray()) {
            switch (ch) {
                case '"': b.append("\\\""); break;
                case '\\': b.append("\\\\"); break;
                case '\n': b.append("\\n"); break;
                case '\r': b.append("\\r"); break;
                case '\t': b.append("\\t"); break;
                default:
                    if (ch < 0x20) b.append(String.format("\\u%04x", (int) ch));
                    else b.append(ch);
            }
        }
        return b.append('"').toString();
    }

    private static byte[] readAll(InputStream in) throws IOException {
        if (in == null) return new byte[0];
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] buf = new byte[16384];
        int n;
        while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
        in.close();
        return out.toByteArray();
    }
}
