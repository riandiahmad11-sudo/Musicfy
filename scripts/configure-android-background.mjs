import fs from 'fs';
import path from 'path';

const ROOT_DIR = process.cwd();
const ANDROID_DIR = path.join(ROOT_DIR, 'android');
const APP_DIR = path.join(ANDROID_DIR, 'app');
const MAIN_DIR = path.join(APP_DIR, 'src', 'main');
const RES_DIR = path.join(MAIN_DIR, 'res');
const PKG_PATH = path.join(MAIN_DIR, 'java', 'com', 'musicfy', 'app');

if (!fs.existsSync(ANDROID_DIR)) {
  console.error('Direktori android/ tidak ditemukan. Jalankan "npx cap add android" terlebih dahulu.');
  process.exit(1);
}

fs.mkdirSync(PKG_PATH, { recursive: true });

// 1. Copy Musicfy PWA icons into Android mipmap directories
const iconMain = path.join(ROOT_DIR, 'public', 'pwa-512x512.png');
const iconSmall = path.join(ROOT_DIR, 'public', 'pwa-192x192.png');
const iconMaskable = path.join(ROOT_DIR, 'public', 'pwa-maskable-512x512.png');

if (fs.existsSync(iconMain)) {
  const mipmapDirs = [
    { dir: 'mipmap-mdpi', file: iconSmall },
    { dir: 'mipmap-hdpi', file: iconSmall },
    { dir: 'mipmap-xhdpi', file: iconMain },
    { dir: 'mipmap-xxhdpi', file: iconMain },
    { dir: 'mipmap-xxxhdpi', file: iconMain },
  ];
  for (const { dir, file } of mipmapDirs) {
    const targetDir = path.join(RES_DIR, dir);
    if (!fs.existsSync(targetDir)) fs.mkdirSync(targetDir, { recursive: true });
    const srcFile = fs.existsSync(file) ? file : iconMain;
    fs.copyFileSync(srcFile, path.join(targetDir, 'ic_launcher.png'));
    fs.copyFileSync(srcFile, path.join(targetDir, 'ic_launcher_round.png'));
    fs.copyFileSync(
      fs.existsSync(iconMaskable) ? iconMaskable : srcFile,
      path.join(targetDir, 'ic_launcher_foreground.png')
    );
  }
}

// 2. Patch AndroidManifest.xml with background media playback permissions & service
const manifestPath = path.join(MAIN_DIR, 'AndroidManifest.xml');
let manifest = fs.readFileSync(manifestPath, 'utf-8');

const requiredPermissions = [
  'android.permission.INTERNET',
  'android.permission.ACCESS_NETWORK_STATE',
  'android.permission.WAKE_LOCK',
  'android.permission.FOREGROUND_SERVICE',
  'android.permission.FOREGROUND_SERVICE_MEDIA_PLAYBACK',
  'android.permission.POST_NOTIFICATIONS',
  'android.permission.MODIFY_AUDIO_SETTINGS',
];

for (const perm of requiredPermissions) {
  if (!manifest.includes(perm)) {
    manifest = manifest.replace(
      '<application',
      `    <uses-permission android:name="${perm}" />\n\n    <application`
    );
  }
}

if (!manifest.includes('android:launchMode=')) {
  manifest = manifest.replace(
    'android:name=".MainActivity"',
    'android:name=".MainActivity"\n            android:launchMode="singleTask"'
  );
}

if (!manifest.includes('android:scheme="com.musicfy.app"')) {
  manifest = manifest.replace(
    '</activity>',
    `            <intent-filter>
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <category android:name="android.intent.category.BROWSABLE" />
                <data android:scheme="com.musicfy.app" android:host="auth" />
            </intent-filter>
        </activity>`
  );
}

if (!manifest.includes('MusicPlaybackService')) {
  manifest = manifest.replace(
    '</application>',
    `        <service
            android:name=".MusicPlaybackService"
            android:enabled="true"
            android:exported="false"
            android:foregroundServiceType="mediaPlayback" />
    </application>`
  );
}

fs.writeFileSync(manifestPath, manifest, 'utf-8');

// 3. Write MusicPlaybackService.java (Foreground Service + WakeLock + WifiLock + MediaSession + Lockscreen Controls)
const serviceJava = `package com.musicfy.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.ServiceInfo;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.media.MediaMetadata;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;

public class MusicPlaybackService extends Service {
    public static final String CHANNEL_ID = "musicfy_playback_channel";
    public static final int NOTIFICATION_ID = 7001;

    public static final String EXTRA_PLAYING = "playing";
    public static final String EXTRA_TITLE = "title";
    public static final String EXTRA_ARTIST = "artist";
    public static final String EXTRA_ALBUM = "album";

    private static final String ACTION_TOGGLE = "com.musicfy.app.ACTION_TOGGLE";
    private static final String ACTION_PREV = "com.musicfy.app.ACTION_PREV";
    private static final String ACTION_NEXT = "com.musicfy.app.ACTION_NEXT";
    private static final String ACTION_STOP = "com.musicfy.app.ACTION_STOP";

    public interface ActionListener {
        void onMediaAction(String action);
    }

    private static volatile boolean currentlyPlaying = false;
    private static volatile boolean serviceRunning = false;
    private static ActionListener actionListener;

    private MediaSession mediaSession;
    private PowerManager.WakeLock wakeLock;
    private WifiManager.WifiLock wifiLock;
    private AudioManager audioManager;
    private AudioFocusRequest audioFocusRequest;
    private NotificationManager notificationManager;

    private String currentTitle = "Musicfy";
    private String currentArtist = "Streaming Musik & Podcast";
    private String currentAlbum = "Musicfy";

    private final BroadcastReceiver actionReceiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            if (intent == null || intent.getAction() == null) return;
            String act = intent.getAction();
            if (ACTION_TOGGLE.equals(act)) {
                dispatchAction("toggle");
            } else if (ACTION_PREV.equals(act)) {
                dispatchAction("prev");
            } else if (ACTION_NEXT.equals(act)) {
                dispatchAction("next");
            } else if (ACTION_STOP.equals(act)) {
                dispatchAction("stop");
                stopSelf();
            }
        }
    };

    private final AudioManager.OnAudioFocusChangeListener focusListener = focusChange -> {
        if (focusChange == AudioManager.AUDIOFOCUS_LOSS || focusChange == AudioManager.AUDIOFOCUS_LOSS_TRANSIENT) {
            if (currentlyPlaying) {
                dispatchAction("pause");
            }
        }
    };

    public static boolean isCurrentlyPlaying() {
        return currentlyPlaying;
    }

    public static boolean isServiceRunning() {
        return serviceRunning;
    }

    public static void setActionListener(ActionListener listener) {
        actionListener = listener;
    }

    private static void dispatchAction(String action) {
        if (actionListener != null) {
            actionListener.onMediaAction(action);
        }
    }

    @Override
    public void onCreate() {
        super.onCreate();
        serviceRunning = true;
        notificationManager = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        audioManager = (AudioManager) getSystemService(Context.AUDIO_SERVICE);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && notificationManager != null) {
            NotificationChannel channel = new NotificationChannel(
                CHANNEL_ID,
                "Pemutar Musik Musicfy",
                NotificationManager.IMPORTANCE_LOW
            );
            channel.setDescription("Kontrol pemutaran musik di latar belakang");
            channel.setShowBadge(false);
            channel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
            notificationManager.createNotificationChannel(channel);
        }

        PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
        if (pm != null) {
            wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "Musicfy::PlaybackWakeLock");
            wakeLock.setReferenceCounted(false);
        }

        WifiManager wm = (WifiManager) getApplicationContext().getSystemService(Context.WIFI_SERVICE);
        if (wm != null) {
            int wifiMode = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q
                ? WifiManager.WIFI_MODE_FULL_LOW_LATENCY
                : WifiManager.WIFI_MODE_FULL_HIGH_PERF;
            wifiLock = wm.createWifiLock(wifiMode, "Musicfy::PlaybackWifiLock");
            wifiLock.setReferenceCounted(false);
        }

        mediaSession = new MediaSession(this, "MusicfyMediaSession");
        mediaSession.setCallback(new MediaSession.Callback() {
            @Override
            public void onPlay() {
                dispatchAction("play");
            }

            @Override
            public void onPause() {
                dispatchAction("pause");
            }

            @Override
            public void onSkipToNext() {
                dispatchAction("next");
            }

            @Override
            public void onSkipToPrevious() {
                dispatchAction("prev");
            }

            @Override
            public void onStop() {
                dispatchAction("stop");
                stopSelf();
            }
        });
        mediaSession.setActive(true);

        IntentFilter filter = new IntentFilter();
        filter.addAction(ACTION_TOGGLE);
        filter.addAction(ACTION_PREV);
        filter.addAction(ACTION_NEXT);
        filter.addAction(ACTION_STOP);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            registerReceiver(actionReceiver, filter, Context.RECEIVER_NOT_EXPORTED);
        } else {
            registerReceiver(actionReceiver, filter);
        }
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null) {
            currentlyPlaying = intent.getBooleanExtra(EXTRA_PLAYING, currentlyPlaying);
            String t = intent.getStringExtra(EXTRA_TITLE);
            String a = intent.getStringExtra(EXTRA_ARTIST);
            String alb = intent.getStringExtra(EXTRA_ALBUM);
            if (t != null && !t.isEmpty()) currentTitle = t;
            if (a != null && !a.isEmpty()) currentArtist = a;
            if (alb != null && !alb.isEmpty()) currentAlbum = alb;
        }

        updateMediaSessionState();
        Notification notification = buildNotification();

        if (currentlyPlaying) {
            acquireWakeLockAndFocus();
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
            } else {
                startForeground(NOTIFICATION_ID, notification);
            }
        } else {
            releaseWakeLock();
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                stopForeground(STOP_FOREGROUND_DETACH);
            } else {
                stopForeground(false);
            }
            if (notificationManager != null) {
                notificationManager.notify(NOTIFICATION_ID, notification);
            }
        }

        return START_STICKY;
    }

    private void updateMediaSessionState() {
        if (mediaSession == null) return;
        MediaMetadata metadata = new MediaMetadata.Builder()
            .putString(MediaMetadata.METADATA_KEY_TITLE, currentTitle)
            .putString(MediaMetadata.METADATA_KEY_ARTIST, currentArtist)
            .putString(MediaMetadata.METADATA_KEY_ALBUM, currentAlbum)
            .build();
        mediaSession.setMetadata(metadata);

        long actions = PlaybackState.ACTION_PLAY
            | PlaybackState.ACTION_PAUSE
            | PlaybackState.ACTION_PLAY_PAUSE
            | PlaybackState.ACTION_SKIP_TO_PREVIOUS
            | PlaybackState.ACTION_SKIP_TO_NEXT
            | PlaybackState.ACTION_STOP;
        int state = currentlyPlaying ? PlaybackState.STATE_PLAYING : PlaybackState.STATE_PAUSED;
        PlaybackState playbackState = new PlaybackState.Builder()
            .setActions(actions)
            .setState(state, PlaybackState.PLAYBACK_POSITION_UNKNOWN, currentlyPlaying ? 1.0f : 0.0f)
            .build();
        mediaSession.setPlaybackState(playbackState);
    }

    private Notification buildNotification() {
        int immutableFlag = Build.VERSION.SDK_INT >= Build.VERSION_CODES.M ? PendingIntent.FLAG_IMMUTABLE : 0;

        Intent openIntent = new Intent(this, MainActivity.class);
        openIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent contentIntent = PendingIntent.getActivity(
            this,
            0,
            openIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | immutableFlag
        );

        PendingIntent prevIntent = PendingIntent.getBroadcast(
            this,
            1,
            new Intent(ACTION_PREV).setPackage(getPackageName()),
            PendingIntent.FLAG_UPDATE_CURRENT | immutableFlag
        );
        PendingIntent toggleIntent = PendingIntent.getBroadcast(
            this,
            2,
            new Intent(ACTION_TOGGLE).setPackage(getPackageName()),
            PendingIntent.FLAG_UPDATE_CURRENT | immutableFlag
        );
        PendingIntent nextIntent = PendingIntent.getBroadcast(
            this,
            3,
            new Intent(ACTION_NEXT).setPackage(getPackageName()),
            PendingIntent.FLAG_UPDATE_CURRENT | immutableFlag
        );

        int toggleIcon = currentlyPlaying
            ? android.R.drawable.ic_media_pause
            : android.R.drawable.ic_media_play;
        String toggleLabel = currentlyPlaying ? "Jeda" : "Putar";

        Notification.Builder builder = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
            ? new Notification.Builder(this, CHANNEL_ID)
            : new Notification.Builder(this);

        builder
            .setSmallIcon(getApplicationInfo().icon)
            .setContentTitle(currentTitle)
            .setContentText(currentArtist)
            .setSubText(currentAlbum)
            .setContentIntent(contentIntent)
            .setOngoing(currentlyPlaying)
            .setOnlyAlertOnce(true)
            .setVisibility(Notification.VISIBILITY_PUBLIC)
            .addAction(new Notification.Action.Builder(
                android.R.drawable.ic_media_previous, "Sebelumnya", prevIntent
            ).build())
            .addAction(new Notification.Action.Builder(
                toggleIcon, toggleLabel, toggleIntent
            ).build())
            .addAction(new Notification.Action.Builder(
                android.R.drawable.ic_media_next, "Berikutnya", nextIntent
            ).build())
            .setStyle(new Notification.MediaStyle()
                .setMediaSession(mediaSession.getSessionToken())
                .setShowActionsInCompactView(0, 1, 2));

        return builder.build();
    }

    private void acquireWakeLockAndFocus() {
        if (wakeLock != null && !wakeLock.isHeld()) {
            wakeLock.acquire(4 * 60 * 60 * 1000L);
        }
        if (wifiLock != null && !wifiLock.isHeld()) {
            wifiLock.acquire();
        }
        if (audioManager != null) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                if (audioFocusRequest == null) {
                    audioFocusRequest = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
                        .setAudioAttributes(new AudioAttributes.Builder()
                            .setUsage(AudioAttributes.USAGE_MEDIA)
                            .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
                            .build())
                        .setOnAudioFocusChangeListener(focusListener)
                        .build();
                }
                audioManager.requestAudioFocus(audioFocusRequest);
            } else {
                audioManager.requestAudioFocus(focusListener, AudioManager.STREAM_MUSIC, AudioManager.AUDIOFOCUS_GAIN);
            }
        }
    }

    private void releaseWakeLock() {
        if (wakeLock != null && wakeLock.isHeld()) {
            wakeLock.release();
        }
        if (wifiLock != null && wifiLock.isHeld()) {
            wifiLock.release();
        }
    }

    @Override
    public void onDestroy() {
        serviceRunning = false;
        currentlyPlaying = false;
        releaseWakeLock();
        if (audioManager != null) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && audioFocusRequest != null) {
                audioManager.abandonAudioFocusRequest(audioFocusRequest);
            } else {
                audioManager.abandonAudioFocus(focusListener);
            }
        }
        if (mediaSession != null) {
            mediaSession.setActive(false);
            mediaSession.release();
        }
        try {
            unregisterReceiver(actionReceiver);
        } catch (Exception ignored) {
        }
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
`;

fs.writeFileSync(path.join(PKG_PATH, 'MusicPlaybackService.java'), serviceJava, 'utf-8');

// 4. Write MainActivity.java with system-bar insets, OAuth deep-link handler, and persistent WebView background playback
const mainActivityJava = `package com.musicfy.app;

import android.Manifest;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.View;
import android.webkit.JavascriptInterface;
import android.webkit.WebSettings;
import android.webkit.WebView;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;
import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLDecoder;
import java.net.URLEncoder;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONArray;
import org.json.JSONObject;

public class MainActivity extends BridgeActivity {
    private static final int REQ_POST_NOTIFICATIONS = 1001;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final ExecutorService mediaExecutor = Executors.newCachedThreadPool();
    private boolean bridgeConfigured = false;
    private String pendingAuthToken = null;
    private String pendingAuthError = null;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        configureSystemBarsAndInsets();

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, REQ_POST_NOTIFICATIONS);
            }
        }

        configureWebViewBridge();
        handleAuthIntent(getIntent());

        MusicPlaybackService.setActionListener(action -> runOnUiThread(() -> {
            if (getBridge() == null || getBridge().getWebView() == null) return;
            String safeAction = action.replace("'", "");
            String js = "window.dispatchEvent(new CustomEvent('musicfy-native-media-action', { detail: '" + safeAction + "' }));";
            getBridge().getWebView().evaluateJavascript(js, null);
        }));
    }

    private void configureSystemBarsAndInsets() {
        WindowCompat.setDecorFitsSystemWindows(getWindow(), true);
        getWindow().setStatusBarColor(Color.parseColor("#0D0E12"));
        getWindow().setNavigationBarColor(Color.parseColor("#0D0E12"));

        WindowInsetsControllerCompat controller = new WindowInsetsControllerCompat(
            getWindow(),
            getWindow().getDecorView()
        );
        controller.setAppearanceLightStatusBars(false);
        controller.setAppearanceLightNavigationBars(false);

        View contentView = findViewById(android.R.id.content);
        if (contentView != null) {
            contentView.setBackgroundColor(Color.parseColor("#0D0E12"));
            ViewCompat.setOnApplyWindowInsetsListener(contentView, (view, windowInsets) -> {
                Insets bars = windowInsets.getInsets(
                    WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout()
                );
                view.setPadding(bars.left, bars.top, bars.right, bars.bottom);
                return WindowInsetsCompat.CONSUMED;
            });
            ViewCompat.requestApplyInsets(contentView);
        }
    }

    @Override
    public void onStart() {
        super.onStart();
        configureWebViewBridge();
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleAuthIntent(intent);
    }

    private void handleAuthIntent(Intent intent) {
        if (intent == null) return;
        Uri data = intent.getData();
        if (data == null) return;
        if (!"com.musicfy.app".equals(data.getScheme()) || !"auth".equals(data.getHost())) {
            return;
        }

        String idToken = extractParam(data, "id_token");
        String authError = extractParam(data, "error");

        if (idToken != null && !idToken.isEmpty()) {
            pendingAuthToken = idToken;
            pendingAuthError = null;
            dispatchAuthResultToWeb(idToken, "");
        } else if (authError != null && !authError.isEmpty()) {
            pendingAuthError = authError;
            dispatchAuthResultToWeb("", authError);
        }
    }

    private String extractParam(Uri data, String key) {
        String queryVal = data.getQueryParameter(key);
        if (queryVal != null && !queryVal.isEmpty()) {
            return queryVal;
        }
        String fragment = data.getFragment();
        if (fragment == null || fragment.isEmpty()) {
            return null;
        }
        String[] pairs = fragment.split("&");
        for (String pair : pairs) {
            int eq = pair.indexOf('=');
            if (eq > 0) {
                String k = pair.substring(0, eq);
                if (key.equals(k)) {
                    try {
                        return URLDecoder.decode(pair.substring(eq + 1), "UTF-8");
                    } catch (Exception e) {
                        return pair.substring(eq + 1);
                    }
                }
            }
        }
        return null;
    }

    private void dispatchAuthResultToWeb(String idToken, String errorMsg) {
        String escapedToken = escapeJs(idToken);
        String escapedError = escapeJs(errorMsg);
        runOnUiThread(() -> {
            if (getBridge() == null || getBridge().getWebView() == null) return;
            String js = "window.dispatchEvent(new CustomEvent('musicfy-native-google-token', { detail: { idToken: '"
                + escapedToken + "', error: '" + escapedError + "' } }));";
            getBridge().getWebView().evaluateJavascript(js, null);
        });
    }

    private String escapeJs(String raw) {
        if (raw == null) return "";
        return raw.replace("\\\\", "\\\\\\\\").replace("'", "\\\\'").replace("\\n", "").replace("\\r", "");
    }

    private void configureWebViewBridge() {
        if (bridgeConfigured || getBridge() == null || getBridge().getWebView() == null) {
            return;
        }
        bridgeConfigured = true;
        WebView webView = getBridge().getWebView();
        WebSettings settings = webView.getSettings();
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setDomStorageEnabled(true);
        webView.addJavascriptInterface(new NativeBgBridge(), "MusicfyNativeBg");
    }

    @Override
    public void onPause() {
        super.onPause();
        scheduleKeepWebViewActive();
    }

    @Override
    public void onStop() {
        super.onStop();
        scheduleKeepWebViewActive();
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (!hasFocus) {
            scheduleKeepWebViewActive();
        }
    }

    @Override
    public void onDestroy() {
        mainHandler.removeCallbacksAndMessages(null);
        mediaExecutor.shutdownNow();
        MusicPlaybackService.setActionListener(null);
        super.onDestroy();
    }

    private void scheduleKeepWebViewActive() {
        keepWebViewActiveIfPlaying();
        mainHandler.postDelayed(this::keepWebViewActiveIfPlaying, 80);
        mainHandler.postDelayed(this::keepWebViewActiveIfPlaying, 300);
    }

    private void keepWebViewActiveIfPlaying() {
        if (MusicPlaybackService.isCurrentlyPlaying() && getBridge() != null) {
            WebView webView = getBridge().getWebView();
            if (webView != null) {
                webView.onResume();
                webView.resumeTimers();
                webView.dispatchWindowVisibilityChanged(View.VISIBLE);
            }
        }
    }

    private class NativeBgBridge {
        @JavascriptInterface
        public void syncState(boolean playing, String title, String artist, String album) {
            Intent intent = new Intent(MainActivity.this, MusicPlaybackService.class);
            intent.putExtra(MusicPlaybackService.EXTRA_PLAYING, playing);
            intent.putExtra(MusicPlaybackService.EXTRA_TITLE, title != null ? title : "Musicfy");
            intent.putExtra(MusicPlaybackService.EXTRA_ARTIST, artist != null ? artist : "Musicfy");
            intent.putExtra(MusicPlaybackService.EXTRA_ALBUM, album != null ? album : "Musicfy");

            if (playing) {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    startForegroundService(intent);
                } else {
                    startService(intent);
                }
                mainHandler.post(MainActivity.this::keepWebViewActiveIfPlaying);
            } else if (MusicPlaybackService.isServiceRunning()) {
                startService(intent);
            }
        }

        @JavascriptInterface
        public void stopPlayback() {
            if (MusicPlaybackService.isServiceRunning()) {
                stopService(new Intent(MainActivity.this, MusicPlaybackService.class));
            }
        }

        @JavascriptInterface
        public void openExternalUrl(String url) {
            if (url == null || url.isEmpty()) return;
            runOnUiThread(() -> {
                try {
                    Intent browserIntent = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
                    browserIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    startActivity(browserIntent);
                } catch (Exception ignored) {
                }
            });
        }

        @JavascriptInterface
        public String consumePendingAuthToken() {
            String tok = pendingAuthToken;
            pendingAuthToken = null;
            return tok != null ? tok : "";
        }

        @JavascriptInterface
        public String consumePendingAuthError() {
            String err = pendingAuthError;
            pendingAuthError = null;
            return err != null ? err : "";
        }

        @JavascriptInterface
        public void resolveMediaAsync(
            final String requestId,
            final String query,
            final String skipCsv,
            final int targetDurationSec,
            final boolean preferAlt
        ) {
            mediaExecutor.execute(() -> {
                JSONArray outputItems = new JSONArray();
                try {
                    Set<String> skipSet = new HashSet<>();
                    if (skipCsv != null && !skipCsv.isEmpty()) {
                        for (String part : skipCsv.split(",")) {
                            String trimmed = part.trim();
                            if (!trimmed.isEmpty()) skipSet.add(trimmed);
                        }
                    }

                    String cleanQ = query != null ? query.trim() : "";
                    if (!cleanQ.isEmpty()) {
                        String primaryQ = preferAlt ? (cleanQ + " lyric") : (cleanQ + " official audio");
                        List<JSONObject> merged = fetchYtCandidates(primaryQ, skipSet, targetDurationSec, preferAlt);
                        if (merged.size() < 4) {
                            List<JSONObject> fallbackList = fetchYtCandidates(cleanQ, skipSet, targetDurationSec, preferAlt);
                            Set<String> seenIds = new HashSet<>();
                            for (JSONObject item : merged) {
                                seenIds.add(item.optString("videoId"));
                            }
                            for (JSONObject item : fallbackList) {
                                String vid = item.optString("videoId");
                                if (!vid.isEmpty() && !seenIds.contains(vid)) {
                                    seenIds.add(vid);
                                    merged.add(item);
                                }
                            }
                        }

                        Collections.sort(merged, (a, b) -> Double.compare(b.optDouble("_score", 0), a.optDouble("_score", 0)));
                        int limit = Math.min(merged.size(), 8);
                        for (int i = 0; i < limit; i++) {
                            JSONObject cand = merged.get(i);
                            JSONObject cleanCand = new JSONObject();
                            cleanCand.put("videoId", cand.optString("videoId"));
                            cleanCand.put("durationSec", cand.optInt("durationSec", 0));
                            cleanCand.put("title", cand.optString("title"));
                            cleanCand.put("author", cand.optString("author"));
                            outputItems.put(cleanCand);
                        }
                    }
                } catch (Exception ignored) {
                }

                final String payloadJson = outputItems.toString();
                runOnUiThread(() -> {
                    if (getBridge() == null || getBridge().getWebView() == null) return;
                    String js = "window.dispatchEvent(new CustomEvent('musicfy-native-resolve-result', { detail: { requestId: "
                        + JSONObject.quote(requestId != null ? requestId : "")
                        + ", items: " + payloadJson + " } }));";
                    getBridge().getWebView().evaluateJavascript(js, null);
                });
            });
        }
    }

    private List<JSONObject> fetchYtCandidates(
        String searchQuery,
        Set<String> skipSet,
        int targetDurationSec,
        boolean preferAlt
    ) {
        List<JSONObject> results = new ArrayList<>();
        HttpURLConnection conn = null;
        try {
            URL url = new URL("https://www.youtube.com/results?search_query=" + URLEncoder.encode(searchQuery, "UTF-8"));
            conn = (HttpURLConnection) url.openConnection();
            conn.setConnectTimeout(7000);
            conn.setReadTimeout(7000);
            conn.setRequestProperty(
                "User-Agent",
                "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36"
            );
            conn.setRequestProperty("Accept-Language", "id-ID,id;q=0.9,en;q=0.8");

            if (conn.getResponseCode() != 200) {
                return results;
            }

            StringBuilder sb = new StringBuilder();
            try (BufferedReader reader = new BufferedReader(new InputStreamReader(conn.getInputStream(), "UTF-8"))) {
                String line;
                while ((line = reader.readLine()) != null) {
                    sb.append(line);
                }
            }

            String html = sb.toString();
            String marker = "var ytInitialData = ";
            int start = html.indexOf(marker);
            if (start < 0) {
                marker = "window[\\\"ytInitialData\\\"] = ";
                start = html.indexOf(marker);
            }
            if (start < 0) return results;

            int jsonStart = start + marker.length();
            int jsonEnd = html.indexOf(";</script>", jsonStart);
            if (jsonEnd <= jsonStart) return results;

            JSONObject root = new JSONObject(html.substring(jsonStart, jsonEnd));
            JSONObject contents = root.optJSONObject("contents");
            if (contents == null) return results;
            JSONObject twoCol = contents.optJSONObject("twoColumnSearchResultsRenderer");
            if (twoCol == null) return results;
            JSONObject primary = twoCol.optJSONObject("primaryContents");
            if (primary == null) return results;
            JSONObject sectionList = primary.optJSONObject("sectionListRenderer");
            if (sectionList == null) return results;
            JSONArray sections = sectionList.optJSONArray("contents");
            if (sections == null) return results;

            Set<String> seen = new HashSet<>();
            for (int s = 0; s < sections.length() && results.size() < 30; s++) {
                JSONObject secObj = sections.optJSONObject(s);
                if (secObj == null) continue;
                JSONObject itemSection = secObj.optJSONObject("itemSectionRenderer");
                if (itemSection == null) continue;
                JSONArray items = itemSection.optJSONArray("contents");
                if (items == null) continue;

                for (int i = 0; i < items.length() && results.size() < 30; i++) {
                    JSONObject itemObj = items.optJSONObject(i);
                    if (itemObj == null) continue;
                    JSONObject vr = itemObj.optJSONObject("videoRenderer");
                    if (vr == null) continue;

                    String videoId = vr.optString("videoId", "");
                    if (videoId.length() < 6 || videoId.length() > 20 || skipSet.contains(videoId) || seen.contains(videoId)) {
                        continue;
                    }

                    JSONObject lengthObj = vr.optJSONObject("lengthText");
                    String lengthText = lengthObj != null ? lengthObj.optString("simpleText", "") : "";
                    int durSec = parseDurationTextSec(lengthText);
                    if (durSec < 75 || durSec > 660) continue;

                    String titleText = extractRunsText(vr.optJSONObject("title"));
                    String authorText = extractRunsText(vr.optJSONObject("ownerText"));
                    if (authorText.isEmpty()) authorText = "Musisi";

                    double score = scoreCandidateJava(titleText, authorText, durSec, targetDurationSec, preferAlt, searchQuery);
                    JSONObject entry = new JSONObject();
                    entry.put("videoId", videoId);
                    entry.put("durationSec", durSec);
                    entry.put("title", titleText);
                    entry.put("author", authorText);
                    entry.put("_score", score);
                    results.add(entry);
                    seen.add(videoId);
                }
            }
        } catch (Exception ignored) {
        } finally {
            if (conn != null) conn.disconnect();
        }
        return results;
    }

    private String extractRunsText(JSONObject obj) {
        if (obj == null) return "";
        JSONArray runs = obj.optJSONArray("runs");
        if (runs != null && runs.length() > 0) {
            JSONObject first = runs.optJSONObject(0);
            if (first != null) return first.optString("text", "");
        }
        return obj.optString("simpleText", "");
    }

    private int parseDurationTextSec(String raw) {
        if (raw == null || raw.trim().isEmpty()) return 0;
        String[] parts = raw.trim().split(":");
        try {
            if (parts.length == 2) {
                return Integer.parseInt(parts[0].trim()) * 60 + Integer.parseInt(parts[1].trim());
            }
            if (parts.length == 3) {
                return Integer.parseInt(parts[0].trim()) * 3600
                    + Integer.parseInt(parts[1].trim()) * 60
                    + Integer.parseInt(parts[2].trim());
            }
        } catch (Exception ignored) {
        }
        return 0;
    }

    private double scoreCandidateJava(
        String rawTitle,
        String rawAuthor,
        int durationSec,
        int targetDurationSec,
        boolean preferAlt,
        String query
    ) {
        String lowerTitle = rawTitle.toLowerCase(Locale.US);
        String lowerAuthor = rawAuthor.toLowerCase(Locale.US);
        String lowerQuery = query != null ? query.toLowerCase(Locale.US) : "";
        double score = 0.0;

        if (preferAlt) {
            if (lowerTitle.contains("lyric") || lowerTitle.contains("lirik")) score += 32;
            if (lowerTitle.contains("official audio") || lowerTitle.contains("audio")) score += 16;
            if (lowerAuthor.endsWith("- topic")) score += 5;
        } else {
            if (lowerAuthor.endsWith("- topic")) score += 45;
            if (lowerTitle.contains("official audio") || lowerTitle.contains("audio")) score += 25;
            if (lowerTitle.contains("lyric") || lowerTitle.contains("lirik")) score += 12;
        }

        if (!lowerQuery.contains("karaoke") && !lowerQuery.contains("instrumental")) {
            if (
                lowerTitle.contains("official video")
                || lowerTitle.contains("official music video")
                || lowerTitle.contains(" mv")
                || lowerTitle.contains("live")
                || lowerTitle.contains("concert")
                || lowerTitle.contains("karaoke")
                || lowerTitle.contains("instrumental")
                || lowerTitle.contains("cover")
                || lowerTitle.contains("remix")
                || lowerTitle.contains("slowed")
                || lowerTitle.contains("reverb")
                || lowerTitle.contains("sped up")
                || lowerTitle.contains("8d")
            ) {
                score -= 35;
            }
        }

        if (targetDurationSec > 0) {
            int diff = Math.abs(durationSec - targetDurationSec);
            score -= diff * 1.1;
            if (diff <= 4) score += 25;
        }

        return score;
    }
}
`;

fs.writeFileSync(path.join(PKG_PATH, 'MainActivity.java'), mainActivityJava, 'utf-8');
console.log('Android background audio service, deep-link OAuth, system insets, and launcher icons configured cleanly.');
