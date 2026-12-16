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

// 3. Write MusicPlaybackService.java (Foreground Service + WakeLock + MediaSession + Lockscreen Controls)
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

// 4. Write MainActivity.java with WebView background playback + JS bridge
const mainActivityJava = `package com.musicfy.app;

import android.Manifest;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Bundle;
import android.webkit.JavascriptInterface;
import android.webkit.WebSettings;
import android.webkit.WebView;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    private static final int REQ_POST_NOTIFICATIONS = 1001;
    private boolean bridgeConfigured = false;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, REQ_POST_NOTIFICATIONS);
            }
        }

        configureWebViewBridge();

        MusicPlaybackService.setActionListener(action -> runOnUiThread(() -> {
            if (getBridge() == null || getBridge().getWebView() == null) return;
            String safeAction = action.replace("'", "");
            String js = "window.dispatchEvent(new CustomEvent('musicfy-native-media-action', { detail: '" + safeAction + "' }));";
            getBridge().getWebView().evaluateJavascript(js, null);
        }));
    }

    @Override
    public void onStart() {
        super.onStart();
        configureWebViewBridge();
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
        keepWebViewActiveIfPlaying();
    }

    @Override
    public void onStop() {
        super.onStop();
        keepWebViewActiveIfPlaying();
    }

    @Override
    public void onDestroy() {
        MusicPlaybackService.setActionListener(null);
        super.onDestroy();
    }

    private void keepWebViewActiveIfPlaying() {
        if (MusicPlaybackService.isCurrentlyPlaying() && getBridge() != null) {
            WebView webView = getBridge().getWebView();
            if (webView != null) {
                webView.onResume();
                webView.resumeTimers();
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
    }
}
`;

fs.writeFileSync(path.join(PKG_PATH, 'MainActivity.java'), mainActivityJava, 'utf-8');
console.log('Android background audio service, manifest, and launcher icons configured cleanly.');
