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

// 0. Resolve authoritative versionName & versionCode from RELEASE_TAG / VITE_APP_VERSION / package.json
function resolveAndroidVersion() {
  let raw = (process.env.RELEASE_TAG || process.env.VITE_APP_VERSION || '').trim();
  if (!raw) {
    try {
      const pkg = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'package.json'), 'utf-8'));
      raw = String(pkg.version || '1.3.0').trim();
    } catch {
      raw = '1.3.0';
    }
  }
  const cleanName = raw.replace(/^v/i, '').split('+')[0] || '1.3.0';
  const parts = cleanName
    .split('-')[0]
    .split('.')
    .map((n) => {
      const parsed = Number.parseInt(n.replace(/[^\d]/g, ''), 10);
      return Number.isFinite(parsed) ? parsed : 0;
    });
  const major = parts[0] ?? 1;
  const minor = parts[1] ?? 0;
  const patch = parts[2] ?? 0;
  const code = Math.max(1, major * 10000 + minor * 100 + patch);
  return { versionName: cleanName, versionCode: code };
}

const { versionName, versionCode } = resolveAndroidVersion();

// Patch android/app/build.gradle or build.gradle.kts with synchronized versionName & versionCode
for (const gradleFile of ['build.gradle', 'build.gradle.kts']) {
  const gradlePath = path.join(APP_DIR, gradleFile);
  if (!fs.existsSync(gradlePath)) continue;
  let gradle = fs.readFileSync(gradlePath, 'utf-8');
  if (gradleFile.endsWith('.kts')) {
    gradle = gradle.replace(/versionCode\s*=\s*\d+/g, `versionCode = ${versionCode}`);
    gradle = gradle.replace(/versionName\s*=\s*"[^"]*"/g, `versionName = "${versionName}"`);
  } else {
    gradle = gradle.replace(/versionCode\s+\d+/g, `versionCode ${versionCode}`);
    gradle = gradle.replace(/versionName\s+"[^"]*"/g, `versionName "${versionName}"`);
  }
  fs.writeFileSync(gradlePath, gradle, 'utf-8');
}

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

if (!manifest.includes('android:hardwareAccelerated=')) {
  manifest = manifest.replace(
    '<application',
    '<application\n        android:hardwareAccelerated="true"'
  );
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

// 4. Write MainActivity.java with system-bar insets, OAuth deep-link handler, WebView UA optimization, InnerTube search & direct audio stream extraction
const mainActivityJava = `package com.musicfy.app;

import android.Manifest;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.util.Base64;
import android.view.View;
import android.webkit.CookieManager;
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
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLDecoder;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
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
    private static final String CHROME_MOBILE_UA =
        "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36";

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
        webView.setLayerType(View.LAYER_TYPE_HARDWARE, null);

        WebSettings settings = webView.getSettings();
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setJavaScriptEnabled(true);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);

        String ua = settings.getUserAgentString();
        if (ua != null && !ua.isEmpty()) {
            String cleanUa = ua.replace("; wv)", ")").replace("; wv;", ";").trim();
            settings.setUserAgentString(cleanUa);
        } else {
            settings.setUserAgentString(CHROME_MOBILE_UA);
        }

        try {
            CookieManager.getInstance().setAcceptCookie(true);
            CookieManager.getInstance().setAcceptThirdPartyCookies(webView, true);
        } catch (Exception ignored) {
        }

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
        public String getAppVersionName() {
            try {
                PackageInfo info = getPackageManager().getPackageInfo(getPackageName(), 0);
                return info.versionName != null ? info.versionName : "${versionName}";
            } catch (Exception e) {
                return "${versionName}";
            }
        }

        @JavascriptInterface
        public int getAppVersionCode() {
            try {
                PackageInfo info = getPackageManager().getPackageInfo(getPackageName(), 0);
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                    return (int) info.getLongVersionCode();
                }
                return info.versionCode;
            } catch (Exception e) {
                return ${versionCode};
            }
        }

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
            resolveMediaAsyncEx(requestId, query, skipCsv, targetDurationSec, preferAlt, false);
        }

        @JavascriptInterface
        public void resolveMediaAsyncEx(
            final String requestId,
            final String query,
            final String skipCsv,
            final int targetDurationSec,
            final boolean preferAlt,
            final boolean rawQuery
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
                        String primaryQ = rawQuery
                            ? cleanQ
                            : (preferAlt ? (cleanQ + " lyric") : (cleanQ + " official audio"));
                        List<JSONObject> merged = fetchYtCandidates(primaryQ, skipSet, targetDurationSec, preferAlt, rawQuery);
                        if (merged.size() < 4 && !rawQuery) {
                            List<JSONObject> fallbackList = fetchYtCandidates(cleanQ, skipSet, targetDurationSec, preferAlt, rawQuery);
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
                        int limit = Math.min(merged.size(), 10);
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

        @JavascriptInterface
        public void resolveAudioStreamAsync(final String requestId, final String videoId) {
            mediaExecutor.execute(() -> {
                JSONObject result = new JSONObject();
                try {
                    if (videoId != null && !videoId.trim().isEmpty()) {
                        result = fetchDirectAudioStream(videoId.trim());
                    }
                } catch (Exception ignored) {
                }
                final String url = result != null ? result.optString("url", "") : "";
                final String mimeType = result != null ? result.optString("mimeType", "") : "";
                final int durationSec = result != null ? result.optInt("durationSec", 0) : 0;
                runOnUiThread(() -> {
                    if (getBridge() == null || getBridge().getWebView() == null) return;
                    String js = "window.dispatchEvent(new CustomEvent('musicfy-native-audio-stream', { detail: { requestId: "
                        + JSONObject.quote(requestId != null ? requestId : "")
                        + ", url: " + JSONObject.quote(url)
                        + ", mimeType: " + JSONObject.quote(mimeType)
                        + ", durationSec: " + durationSec
                        + " } }));";
                    getBridge().getWebView().evaluateJavascript(js, null);
                });
            });
        }

        @JavascriptInterface
        public void downloadAudioOfflineAsync(
            final String requestId,
            final String videoId,
            final String quality
        ) {
            mediaExecutor.execute(() -> {
                String safeReqId = requestId != null ? requestId : "";
                boolean preferStandard = "standard".equalsIgnoreCase(quality);
                String outMime = "audio/mp4";
                byte[] downloaded = null;

                try {
                    String cleanId = videoId != null ? videoId.trim() : "";
                    if (!cleanId.isEmpty()) {
                        String[][] clients = new String[][] {
                            { "IOS", "19.29.1", "com.google.ios.youtube/19.29.1 (iPhone16,2; U; CPU iOS 17_5_1 like Mac OS X)", "1" },
                            { "ANDROID_VR", "1.60.19", "com.google.android.apps.youtube.vr.oculus/1.60.19 (Linux; U; Android 12L; eureka-user Build/SQ3A.220605.009.A1)", "0" },
                            { "ANDROID", "19.29.37", "com.google.android.youtube/19.29.37 (Linux; U; Android 14) gzip", "0" }
                        };

                        for (String[] cli : clients) {
                            JSONObject info = queryInnerTubeAudioFormatEx(
                                cleanId,
                                cli[0],
                                cli[1],
                                cli[2],
                                "1".equals(cli[3]),
                                preferStandard
                            );
                            if (info == null) continue;
                            String streamUrl = info.optString("url", "");
                            if (!streamUrl.startsWith("https://")) continue;

                            byte[] bytes = downloadAudioBytes(streamUrl, cli[2], 22 * 1024 * 1024);
                            if (bytes != null && bytes.length > 16384) {
                                downloaded = bytes;
                                String rawMime = info.optString("mimeType", "audio/mp4");
                                int semi = rawMime.indexOf(';');
                                outMime = (semi > 0 ? rawMime.substring(0, semi) : rawMime).trim();
                                if (outMime.isEmpty()) outMime = "audio/mp4";
                                break;
                            }
                        }
                    }
                } catch (Exception ignored) {
                }

                if (downloaded != null && downloaded.length > 0) {
                    String fullB64 = Base64.encodeToString(downloaded, Base64.NO_WRAP);
                    int sliceSize = 262144;
                    int totalLen = fullB64.length();
                    for (int pos = 0; pos < totalLen; pos += sliceSize) {
                        final String chunk = fullB64.substring(pos, Math.min(totalLen, pos + sliceSize));
                        runOnUiThread(() -> {
                            if (getBridge() == null || getBridge().getWebView() == null) return;
                            String js = "window.dispatchEvent(new CustomEvent('musicfy-native-audio-download-chunk', { detail: { requestId: "
                                + JSONObject.quote(safeReqId)
                                + ", chunk: " + JSONObject.quote(chunk)
                                + " } }));";
                            getBridge().getWebView().evaluateJavascript(js, null);
                        });
                    }
                    final String finalMime = outMime;
                    final int finalSize = downloaded.length;
                    runOnUiThread(() -> {
                        if (getBridge() == null || getBridge().getWebView() == null) return;
                        String js = "window.dispatchEvent(new CustomEvent('musicfy-native-audio-download-done', { detail: { requestId: "
                            + JSONObject.quote(safeReqId)
                            + ", ok: true, mimeType: " + JSONObject.quote(finalMime)
                            + ", sizeBytes: " + finalSize
                            + " } }));";
                        getBridge().getWebView().evaluateJavascript(js, null);
                    });
                } else {
                    runOnUiThread(() -> {
                        if (getBridge() == null || getBridge().getWebView() == null) return;
                        String js = "window.dispatchEvent(new CustomEvent('musicfy-native-audio-download-done', { detail: { requestId: "
                            + JSONObject.quote(safeReqId)
                            + ", ok: false } }));";
                        getBridge().getWebView().evaluateJavascript(js, null);
                    });
                }
            });
        }
    }

    private List<JSONObject> fetchYtCandidates(
        String searchQuery,
        Set<String> skipSet,
        int targetDurationSec,
        boolean preferAlt,
        boolean rawQuery
    ) {
        List<JSONObject> innerTubeResults = fetchYtCandidatesInnerTube(searchQuery, skipSet, targetDurationSec, preferAlt, rawQuery);
        if (!innerTubeResults.isEmpty()) {
            return innerTubeResults;
        }
        return fetchYtCandidatesHtml(searchQuery, skipSet, targetDurationSec, preferAlt, rawQuery);
    }

    private List<JSONObject> fetchYtCandidatesInnerTube(
        String searchQuery,
        Set<String> skipSet,
        int targetDurationSec,
        boolean preferAlt,
        boolean rawQuery
    ) {
        List<JSONObject> results = new ArrayList<>();
        HttpURLConnection conn = null;
        try {
            URL url = new URL("https://www.youtube.com/youtubei/v1/search?prettyPrint=false");
            conn = (HttpURLConnection) url.openConnection();
            conn.setRequestMethod("POST");
            conn.setDoOutput(true);
            conn.setConnectTimeout(5500);
            conn.setReadTimeout(5500);
            conn.setRequestProperty("Content-Type", "application/json; charset=UTF-8");
            conn.setRequestProperty(
                "User-Agent",
                "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"
            );
            conn.setRequestProperty("Origin", "https://www.youtube.com");
            conn.setRequestProperty("Referer", "https://www.youtube.com/");

            JSONObject client = new JSONObject();
            client.put("clientName", "WEB");
            client.put("clientVersion", "2.20241126.01.00");
            client.put("hl", "id");
            client.put("gl", "ID");

            JSONObject context = new JSONObject();
            context.put("client", client);

            JSONObject payload = new JSONObject();
            payload.put("context", context);
            payload.put("query", searchQuery);

            try (OutputStream os = conn.getOutputStream()) {
                os.write(payload.toString().getBytes(StandardCharsets.UTF_8));
            }

            if (conn.getResponseCode() != 200) {
                return results;
            }

            StringBuilder sb = new StringBuilder();
            try (BufferedReader reader = new BufferedReader(new InputStreamReader(conn.getInputStream(), StandardCharsets.UTF_8))) {
                String line;
                while ((line = reader.readLine()) != null) {
                    sb.append(line);
                }
            }

            JSONObject root = new JSONObject(sb.toString());
            Set<String> seen = new HashSet<>();
            collectVideoRenderers(root, results, seen, skipSet, targetDurationSec, preferAlt, rawQuery, searchQuery);
        } catch (Exception ignored) {
        } finally {
            if (conn != null) conn.disconnect();
        }
        return results;
    }

    private void collectVideoRenderers(
        Object node,
        List<JSONObject> results,
        Set<String> seen,
        Set<String> skipSet,
        int targetDurationSec,
        boolean preferAlt,
        boolean rawQuery,
        String searchQuery
    ) {
        if (node == null || results.size() >= 30) return;
        if (node instanceof JSONObject) {
            JSONObject obj = (JSONObject) node;
            JSONObject vr = obj.optJSONObject("videoRenderer");
            if (vr != null) {
                addVideoRendererEntry(vr, results, seen, skipSet, targetDurationSec, preferAlt, rawQuery, searchQuery);
                return;
            }
            JSONArray names = obj.names();
            if (names != null) {
                for (int i = 0; i < names.length() && results.size() < 30; i++) {
                    String key = names.optString(i);
                    collectVideoRenderers(obj.opt(key), results, seen, skipSet, targetDurationSec, preferAlt, rawQuery, searchQuery);
                }
            }
        } else if (node instanceof JSONArray) {
            JSONArray arr = (JSONArray) node;
            for (int i = 0; i < arr.length() && results.size() < 30; i++) {
                collectVideoRenderers(arr.opt(i), results, seen, skipSet, targetDurationSec, preferAlt, rawQuery, searchQuery);
            }
        }
    }

    private void addVideoRendererEntry(
        JSONObject vr,
        List<JSONObject> results,
        Set<String> seen,
        Set<String> skipSet,
        int targetDurationSec,
        boolean preferAlt,
        boolean rawQuery,
        String searchQuery
    ) {
        try {
            String videoId = vr.optString("videoId", "");
            if (videoId.length() < 6 || videoId.length() > 20 || skipSet.contains(videoId) || seen.contains(videoId)) {
                return;
            }

            JSONObject lengthObj = vr.optJSONObject("lengthText");
            String lengthText = lengthObj != null ? lengthObj.optString("simpleText", "") : "";
            int durSec = parseDurationTextSec(lengthText);
            int minDur = rawQuery ? 45 : 75;
            int maxDur = rawQuery ? 900 : 660;
            if (durSec < minDur || durSec > maxDur) return;

            String titleText = extractRunsText(vr.optJSONObject("title"));
            String authorText = extractRunsText(vr.optJSONObject("ownerText"));
            if (authorText.isEmpty()) authorText = extractRunsText(vr.optJSONObject("shortBylineText"));
            if (authorText.isEmpty()) authorText = "Musisi";

            double score = rawQuery
                ? scoreVideoClipJava(titleText, authorText, durSec, targetDurationSec)
                : scoreCandidateJava(titleText, authorText, durSec, targetDurationSec, preferAlt, searchQuery);

            JSONObject entry = new JSONObject();
            entry.put("videoId", videoId);
            entry.put("durationSec", durSec);
            entry.put("title", titleText);
            entry.put("author", authorText);
            entry.put("_score", score);
            results.add(entry);
            seen.add(videoId);
        } catch (Exception ignored) {
        }
    }

    private List<JSONObject> fetchYtCandidatesHtml(
        String searchQuery,
        Set<String> skipSet,
        int targetDurationSec,
        boolean preferAlt,
        boolean rawQuery
    ) {
        List<JSONObject> results = new ArrayList<>();
        HttpURLConnection conn = null;
        try {
            URL url = new URL("https://www.youtube.com/results?search_query=" + URLEncoder.encode(searchQuery, "UTF-8"));
            conn = (HttpURLConnection) url.openConnection();
            conn.setConnectTimeout(6000);
            conn.setReadTimeout(6000);
            conn.setRequestProperty(
                "User-Agent",
                "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"
            );
            conn.setRequestProperty("Accept-Language", "id-ID,id;q=0.9,en;q=0.8");
            conn.setRequestProperty("Cookie", "SOCS=CAISHAgBEhJnd3NfMjAyNDAxMTAtMF9SQzEaAmVuIAEaBgiA_LCuBg");

            if (conn.getResponseCode() != 200) {
                return results;
            }

            StringBuilder sb = new StringBuilder();
            try (BufferedReader reader = new BufferedReader(new InputStreamReader(conn.getInputStream(), StandardCharsets.UTF_8))) {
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
            Set<String> seen = new HashSet<>();
            collectVideoRenderers(root, results, seen, skipSet, targetDurationSec, preferAlt, rawQuery, searchQuery);
        } catch (Exception ignored) {
        } finally {
            if (conn != null) conn.disconnect();
        }
        return results;
    }

    private JSONObject fetchDirectAudioStream(String videoId) {
        JSONObject iosRes = queryInnerTubeAudioFormat(
            videoId,
            "IOS",
            "19.29.1",
            "com.google.ios.youtube/19.29.1 (iPhone16,2; U; CPU iOS 17_5_1 like Mac OS X)",
            true
        );
        if (iosRes != null && !iosRes.optString("url", "").isEmpty()) {
            return iosRes;
        }

        JSONObject vrRes = queryInnerTubeAudioFormat(
            videoId,
            "ANDROID_VR",
            "1.60.19",
            "com.google.android.apps.youtube.vr.oculus/1.60.19 (Linux; U; Android 12L; eureka-user Build/SQ3A.220605.009.A1)",
            false
        );
        if (vrRes != null && !vrRes.optString("url", "").isEmpty()) {
            return vrRes;
        }

        JSONObject androidRes = queryInnerTubeAudioFormat(
            videoId,
            "ANDROID",
            "19.29.37",
            "com.google.android.youtube/19.29.37 (Linux; U; Android 14) gzip",
            false
        );
        if (androidRes != null && !androidRes.optString("url", "").isEmpty()) {
            return androidRes;
        }

        return new JSONObject();
    }

    private JSONObject queryInnerTubeAudioFormat(
        String videoId,
        String clientName,
        String clientVersion,
        String userAgent,
        boolean includeIosDevice
    ) {
        return queryInnerTubeAudioFormatEx(videoId, clientName, clientVersion, userAgent, includeIosDevice, false);
    }

    private JSONObject queryInnerTubeAudioFormatEx(
        String videoId,
        String clientName,
        String clientVersion,
        String userAgent,
        boolean includeIosDevice,
        boolean preferStandardBitrate
    ) {
        HttpURLConnection conn = null;
        try {
            URL url = new URL("https://www.youtube.com/youtubei/v1/player?prettyPrint=false");
            conn = (HttpURLConnection) url.openConnection();
            conn.setRequestMethod("POST");
            conn.setDoOutput(true);
            conn.setConnectTimeout(4500);
            conn.setReadTimeout(4500);
            conn.setRequestProperty("Content-Type", "application/json; charset=UTF-8");
            conn.setRequestProperty("User-Agent", userAgent);

            JSONObject client = new JSONObject();
            client.put("clientName", clientName);
            client.put("clientVersion", clientVersion);
            client.put("hl", "id");
            client.put("gl", "ID");
            if (includeIosDevice) {
                client.put("deviceMake", "Apple");
                client.put("deviceModel", "iPhone16,2");
                client.put("osName", "iPhone");
                client.put("osVersion", "17.5.1.21F90");
            } else {
                client.put("androidSdkVersion", 34);
            }

            JSONObject context = new JSONObject();
            context.put("client", client);

            JSONObject payload = new JSONObject();
            payload.put("context", context);
            payload.put("videoId", videoId);
            payload.put("contentCheckOk", true);
            payload.put("racyCheckOk", true);

            try (OutputStream os = conn.getOutputStream()) {
                os.write(payload.toString().getBytes(StandardCharsets.UTF_8));
            }

            if (conn.getResponseCode() != 200) return null;

            StringBuilder sb = new StringBuilder();
            try (BufferedReader reader = new BufferedReader(new InputStreamReader(conn.getInputStream(), StandardCharsets.UTF_8))) {
                String line;
                while ((line = reader.readLine()) != null) {
                    sb.append(line);
                }
            }

            JSONObject root = new JSONObject(sb.toString());
            JSONObject streamingData = root.optJSONObject("streamingData");
            if (streamingData == null) return null;

            JSONArray adaptive = streamingData.optJSONArray("adaptiveFormats");
            if (adaptive == null) return null;

            String bestUrl = "";
            String bestMime = "";
            int bestScore = Integer.MIN_VALUE;
            int durationSec = 0;

            for (int i = 0; i < adaptive.length(); i++) {
                JSONObject fmt = adaptive.optJSONObject(i);
                if (fmt == null) continue;
                String directUrl = fmt.optString("url", "");
                if (directUrl.isEmpty()) continue;
                String mime = fmt.optString("mimeType", "").toLowerCase(Locale.US);
                if (!mime.startsWith("audio/")) continue;

                int bitrate = fmt.optInt("bitrate", 0);
                int mp4Bonus = mime.contains("audio/mp4") ? 1000000 : 0;
                int qualityScore = preferStandardBitrate
                    ? (bitrate > 0 && bitrate <= 145000 ? 500000 + bitrate : Math.max(0, 300000 - bitrate))
                    : bitrate;
                int score = mp4Bonus + qualityScore;
                if (score > bestScore) {
                    bestScore = score;
                    bestUrl = directUrl;
                    bestMime = mime;
                    long approxMs = fmt.optLong("approxDurationMs", 0L);
                    if (approxMs > 0) {
                        durationSec = (int) Math.round(approxMs / 1000.0);
                    }
                }
            }

            if (!bestUrl.isEmpty()) {
                JSONObject res = new JSONObject();
                res.put("url", bestUrl);
                res.put("mimeType", bestMime);
                res.put("durationSec", durationSec);
                return res;
            }
        } catch (Exception ignored) {
        } finally {
            if (conn != null) conn.disconnect();
        }
        return null;
    }

    private byte[] downloadAudioBytes(String streamUrl, String userAgent, int maxBytes) {
        HttpURLConnection conn = null;
        try {
            URL url = new URL(streamUrl);
            conn = (HttpURLConnection) url.openConnection();
            conn.setInstanceFollowRedirects(true);
            conn.setConnectTimeout(10000);
            conn.setReadTimeout(25000);
            if (userAgent != null && !userAgent.isEmpty()) {
                conn.setRequestProperty("User-Agent", userAgent);
            }
            int code = conn.getResponseCode();
            if (code < 200 || code >= 300) return null;

            int contentLen = conn.getContentLength();
            if (contentLen > maxBytes) return null;

            ByteArrayOutputStream baos = new ByteArrayOutputStream(
                contentLen > 0 && contentLen <= maxBytes ? contentLen : 1024 * 1024
            );
            byte[] buf = new byte[32768];
            int total = 0;
            try (InputStream is = conn.getInputStream()) {
                int read;
                while ((read = is.read(buf)) != -1) {
                    total += read;
                    if (total > maxBytes) {
                        return null;
                    }
                    baos.write(buf, 0, read);
                }
            }
            return baos.toByteArray();
        } catch (Exception ignored) {
            return null;
        } finally {
            if (conn != null) conn.disconnect();
        }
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

    private double scoreVideoClipJava(String rawTitle, String rawAuthor, int durationSec, int targetDurationSec) {
        String lowerTitle = rawTitle.toLowerCase(Locale.US);
        String lowerAuthor = rawAuthor.toLowerCase(Locale.US);
        double score = 0.0;
        if (lowerTitle.contains("official music video") || lowerTitle.contains("official mv") || lowerTitle.contains("official video clip")) {
            score += 60;
        } else if (lowerTitle.contains("official video")) {
            score += 45;
        } else if (lowerTitle.contains("music video") || lowerTitle.contains("video clip") || lowerTitle.contains(" mv")) {
            score += 25;
        }
        if (lowerAuthor.contains("vevo") || lowerAuthor.contains("official")) score += 20;
        if (lowerAuthor.endsWith("- topic")) score -= 60;
        if (lowerTitle.contains("cover") || lowerTitle.contains("karaoke") || lowerTitle.contains("lyric") || lowerTitle.contains("lirik") || lowerTitle.contains("audio only")) {
            score -= 50;
        }
        if (targetDurationSec > 0) {
            int diff = Math.abs(durationSec - targetDurationSec);
            score -= diff * 0.6;
        }
        return score;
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
console.log(
  `Android background audio service, InnerTube media/audio-stream bridge, WebView UA optimization, and build version ${versionName} (${versionCode}) configured cleanly.`
);
