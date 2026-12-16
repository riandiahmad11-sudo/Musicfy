import React, { useMemo, useRef, useState } from 'react';
import {
  Check,
  Disc3,
  Edit3,
  Eye,
  EyeOff,
  Film,
  Image as ImageIcon,
  LogIn,
  Music,
  Pause,
  Play,
  Plus,
  Search,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import { MusicianTrack, Track } from '../types';
import { AVAILABLE_GENRES, COVER_INDO_INDIE, formatLyricsToLrc, parseLrcLyrics } from '../data/catalog';
import { formatTimeSec } from '../utils/offlineStorage';

const DEFAULT_MUSICIAN_COVER = COVER_INDO_INDIE;

const MUSICIAN_GENRES = Array.from(
  new Set([
    ...AVAILABLE_GENRES,
    'Pop Indonesia',
    'Indie Nusantara',
    'Akustik & Folk',
    'Rock & Alternatif',
    'R&B & Soul',
    'Hip-Hop / Rap',
    'Electronic',
    'Jazz',
    'Dangdut / Koplo',
  ])
);

const MOOD_OPTIONS = [
  'Hangat & Melankolis',
  'Optimis & Cerah',
  'Penuh Semangat',
  'Santai Malam',
  'Akustik Intim',
  'Enerjik Panggung',
];

const KEY_OPTIONS = [
  'C Major',
  'G Major',
  'D Major',
  'A Major',
  'E Major',
  'F Major',
  'A Minor',
  'E Minor',
  'D Minor',
  'B Minor',
];

export function musicianTrackToPlayableTrack(item: MusicianTrack): Track {
  return {
    id: `mus_${item.id}`,
    title: item.title,
    artist: item.artistName,
    artistId: `artist_mus_${item.ownerId}`,
    album: item.album || 'Single',
    albumId: 'alb_musician_upload',
    genre: item.genre || 'Pop Indonesia',
    mood: item.mood || 'Karya Musisi',
    source: 'musicfy_catalog',
    sourceUrl: '#musician-upload',
    streamUrl: item.streamUrl,
    coverUrl: item.coverUrl || DEFAULT_MUSICIAN_COVER,
    durationSec: item.durationSec || 180,
    bpm: item.bpm || 100,
    musicalKey: item.musicalKey || 'C Major',
    chords: ['Cmaj7', 'Am7', 'Fmaj7', 'G6'],
    lyrics: parseLrcLyrics(item.lyricsLrc || ''),
    releaseYear: item.releaseYear || new Date().getFullYear(),
  };
}

function normalizeLyricsInputToLrc(rawText: string, durationSec: number): string {
  const clean = rawText.trim();
  if (!clean) return '';
  const hasTimestamps = /\[\d{1,2}:\d{2}(?:\.\d{1,2})?\]/.test(clean);
  if (hasTimestamps) {
    return clean.slice(0, 12000);
  }
  const lines = clean
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  if (lines.length === 0) return '';
  const safeDuration = Math.max(15, durationSec);
  const step = Math.max(2, Math.floor((safeDuration - 4) / lines.length));
  const timedLines = lines.map((text, idx) => ({
    timeSec: Math.min(safeDuration - 2, 2 + idx * step),
    text,
  }));
  return formatLyricsToLrc(timedLines).slice(0, 12000);
}

async function extractAudioDuration(file: File): Promise<number> {
  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const audio = new Audio();
    const cleanup = () => {
      audio.src = '';
      URL.revokeObjectURL(objectUrl);
    };
    const timer = window.setTimeout(() => {
      cleanup();
      resolve(180);
    }, 3500);

    audio.addEventListener('loadedmetadata', () => {
      window.clearTimeout(timer);
      const dur = Number.isFinite(audio.duration) && audio.duration > 4 ? Math.round(audio.duration) : 180;
      cleanup();
      resolve(Math.min(1800, Math.max(5, dur)));
    });
    audio.addEventListener('error', () => {
      window.clearTimeout(timer);
      cleanup();
      resolve(180);
    });
    audio.preload = 'metadata';
    audio.src = objectUrl;
  });
}

export interface MusicianUploadSubmitPayload {
  title: string;
  artistName: string;
  album: string;
  genre: string;
  mood: string;
  description?: string;
  releaseYear: number;
  durationSec: number;
  bpm: number;
  musicalKey: string;
  lyricsLrc: string;
  streamUrl: string;
  coverUrl?: string;
  isPublished: boolean;
}

interface MusicianUploadViewProps {
  userId: string | null;
  userName: string | null;
  myMusicianTracks: MusicianTrack[];
  publishedMusicianTracks: MusicianTrack[];
  currentTrackId: string | null;
  onCreateMusicianTrack: (payload: MusicianUploadSubmitPayload) => Promise<void>;
  onUpdateMusicianTrack: (trackId: string, patch: Partial<MusicianUploadSubmitPayload>) => Promise<void>;
  onDeleteMusicianTrack: (trackId: string) => Promise<void>;
  onPlayTrack: (track: Track, queue?: Track[]) => void;
  onAddToPlaylistClick: (track: Track) => void;
  onOpenVideoClip?: (track: Track, queue?: Track[]) => void;
  onRequireSignIn: () => void;
}

export const MusicianUploadView: React.FC<MusicianUploadViewProps> = React.memo(({
  userId,
  userName,
  myMusicianTracks,
  publishedMusicianTracks,
  currentTrackId,
  onCreateMusicianTrack,
  onUpdateMusicianTrack,
  onDeleteMusicianTrack,
  onPlayTrack,
  onAddToPlaylistClick,
  onOpenVideoClip,
  onRequireSignIn,
}) => {
  // Form fields
  const [title, setTitle] = useState('');
  const [artistName, setArtistName] = useState(userName || '');
  const [album, setAlbum] = useState('Single');
  const [genre, setGenre] = useState(MUSICIAN_GENRES[0] || 'Pop Indonesia');
  const [mood, setMood] = useState(MOOD_OPTIONS[0]);
  const [description, setDescription] = useState('');
  const [releaseYear, setReleaseYear] = useState<number>(new Date().getFullYear());
  const [bpm, setBpm] = useState<number>(100);
  const [musicalKey, setMusicalKey] = useState('C Major');
  const [lyricsText, setLyricsText] = useState('');
  const [isPublished, setIsPublished] = useState(true);

  // Audio & cover selection
  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [audioPreviewUrl, setAudioPreviewUrl] = useState<string | null>(null);
  const [detectedDurationSec, setDetectedDurationSec] = useState<number>(180);
  const [isPreviewPlaying, setIsPreviewPlaying] = useState(false);

  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [coverPreviewUrl, setCoverPreviewUrl] = useState<string | null>(null);

  // Editing existing track state
  const [editingTrackId, setEditingTrackId] = useState<string | null>(null);

  // Status & list controls
  const [submitting, setSubmitting] = useState(false);
  const [submitStepLabel, setSubmitStepLabel] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [catalogTab, setCatalogTab] = useState<'mine' | 'community'>('mine');
  const [searchTerm, setSearchTerm] = useState('');
  const [genreFilter, setGenreFilter] = useState('Semua');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busyTrackId, setBusyTrackId] = useState<string | null>(null);

  const audioInputRef = useRef<HTMLInputElement | null>(null);
  const coverInputRef = useRef<HTMLInputElement | null>(null);
  const previewAudioElRef = useRef<HTMLAudioElement | null>(null);

  const publishedCountMine = useMemo(
    () => myMusicianTracks.filter((t) => t.isPublished).length,
    [myMusicianTracks]
  );

  const communityGenres = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of publishedMusicianTracks) {
      const g = (item.genre || 'Pop Indonesia').trim();
      counts.set(g, (counts.get(g) ?? 0) + 1);
    }
    return ['Semua', ...Array.from(counts.keys()).sort((a, b) => a.localeCompare(b))];
  }, [publishedMusicianTracks]);

  const filteredCommunityTracks = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return publishedMusicianTracks.filter((item) => {
      if (genreFilter !== 'Semua' && item.genre.toLowerCase() !== genreFilter.toLowerCase()) {
        return false;
      }
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.artistName.toLowerCase().includes(q) ||
        item.album.toLowerCase().includes(q) ||
        item.genre.toLowerCase().includes(q)
      );
    });
  }, [publishedMusicianTracks, genreFilter, searchTerm]);

  const resetForm = () => {
    setEditingTrackId(null);
    setTitle('');
    setArtistName(userName || '');
    setAlbum('Single');
    setGenre(MUSICIAN_GENRES[0] || 'Pop Indonesia');
    setMood(MOOD_OPTIONS[0]);
    setDescription('');
    setReleaseYear(new Date().getFullYear());
    setBpm(100);
    setMusicalKey('C Major');
    setLyricsText('');
    setIsPublished(true);
    if (previewAudioElRef.current) {
      previewAudioElRef.current.pause();
    }
    setIsPreviewPlaying(false);
    if (audioPreviewUrl && audioPreviewUrl.startsWith('blob:')) {
      URL.revokeObjectURL(audioPreviewUrl);
    }
    setAudioFile(null);
    setAudioPreviewUrl(null);
    setDetectedDurationSec(180);
    if (coverPreviewUrl && coverPreviewUrl.startsWith('blob:')) {
      URL.revokeObjectURL(coverPreviewUrl);
    }
    setCoverFile(null);
    setCoverPreviewUrl(null);
    if (audioInputRef.current) audioInputRef.current.value = '';
    if (coverInputRef.current) coverInputRef.current.value = '';
  };

  const handleAudioPicked = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setSuccessMsg(null);
    const maxBytes = 30 * 1024 * 1024;
    if (file.size > maxBytes) {
      setError('Ukuran file audio terlalu besar (maksimal 30 MB).');
      return;
    }

    if (audioPreviewUrl && audioPreviewUrl.startsWith('blob:')) {
      URL.revokeObjectURL(audioPreviewUrl);
    }
    const objUrl = URL.createObjectURL(file);
    setAudioFile(file);
    setAudioPreviewUrl(objUrl);
    setIsPreviewPlaying(false);

    if (!title.trim()) {
      const cleanedName = file.name.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' ').trim();
      setTitle(cleanedName.slice(0, 120));
    }
    if (!artistName.trim() && userName) {
      setArtistName(userName);
    }

    const dur = await extractAudioDuration(file);
    setDetectedDurationSec(dur);
  };

  const handleCoverPicked = (file: File | undefined) => {
    if (!file) return;
    setError(null);
    if (file.size > 5 * 1024 * 1024) {
      setError('Ukuran file sampul gambar maksimal 5 MB.');
      return;
    }
    if (coverPreviewUrl && coverPreviewUrl.startsWith('blob:')) {
      URL.revokeObjectURL(coverPreviewUrl);
    }
    setCoverFile(file);
    setCoverPreviewUrl(URL.createObjectURL(file));
  };

  const startEditTrack = (track: MusicianTrack) => {
    setEditingTrackId(track.id);
    setTitle(track.title);
    setArtistName(track.artistName);
    setAlbum(track.album || 'Single');
    setGenre(track.genre || MUSICIAN_GENRES[0]);
    setMood(track.mood || MOOD_OPTIONS[0]);
    setDescription(track.description || '');
    setReleaseYear(track.releaseYear || new Date().getFullYear());
    setBpm(track.bpm || 100);
    setMusicalKey(track.musicalKey || 'C Major');
    setLyricsText(track.lyricsLrc || '');
    setIsPublished(track.isPublished);
    setAudioFile(null);
    setAudioPreviewUrl(track.streamUrl);
    setDetectedDurationSec(track.durationSec || 180);
    setCoverFile(null);
    setCoverPreviewUrl(track.coverUrl || null);
    setError(null);
    setSuccessMsg(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleTogglePreviewPlayback = () => {
    const el = previewAudioElRef.current;
    if (!el || !audioPreviewUrl) return;
    if (el.paused) {
      void el.play().then(() => setIsPreviewPlaying(true)).catch(() => setIsPreviewPlaying(false));
    } else {
      el.pause();
      setIsPreviewPlaying(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);

    if (!userId) {
      onRequireSignIn();
      return;
    }

    const cleanTitle = title.trim().slice(0, 120);
    const cleanArtist = (artistName.trim() || userName || 'Musisi Independen').slice(0, 120);
    const cleanAlbum = (album.trim() || 'Single').slice(0, 120);
    const cleanGenre = genre.trim().slice(0, 50) || 'Pop Indonesia';
    const cleanMood = mood.trim().slice(0, 50) || MOOD_OPTIONS[0];
    const cleanDesc = description.trim().slice(0, 600);
    const cleanYear = Math.min(2100, Math.max(1950, Math.round(releaseYear || new Date().getFullYear())));
    const cleanBpm = Math.min(240, Math.max(40, Math.round(bpm || 100)));
    const cleanKey = musicalKey.trim().slice(0, 24) || 'C Major';
    const cleanDuration = Math.min(1800, Math.max(5, Math.round(detectedDurationSec || 180)));
    const normalizedLrc = normalizeLyricsInputToLrc(lyricsText, cleanDuration);

    if (!cleanTitle) {
      setError('Judul lagu wajib diisi.');
      return;
    }
    if (!editingTrackId && !audioFile) {
      setError('Silakan pilih berkas audio master lagu Anda terlebih dahulu (MP3, WAV, M4A, OGG, FLAC).');
      return;
    }

    setSubmitting(true);
    try {
      let finalStreamUrl = editingTrackId ? audioPreviewUrl || '' : '';
      let finalCoverUrl = coverPreviewUrl && !coverPreviewUrl.startsWith('blob:') ? coverPreviewUrl : undefined;

      if (audioFile) {
        setSubmitStepLabel('Mengunggah berkas audio master...');
        const resAudio = await fetch('/api/musician/upload-audio', {
          method: 'POST',
          headers: {
            'Content-Type': audioFile.type || 'application/octet-stream',
            'X-File-Name': encodeURIComponent(audioFile.name),
          },
          body: audioFile,
        });
        const audioData = await resAudio.json();
        if (!resAudio.ok || !audioData.streamUrl) {
          throw new Error(audioData.error || 'Gagal mengunggah berkas audio.');
        }
        finalStreamUrl = audioData.streamUrl;
      }

      if (coverFile) {
        setSubmitStepLabel('Mengunggah sampul lagu...');
        const resCover = await fetch('/api/musician/upload-cover', {
          method: 'POST',
          headers: {
            'Content-Type': coverFile.type || 'application/octet-stream',
          },
          body: coverFile,
        });
        const coverData = await resCover.json();
        if (!resCover.ok || !coverData.coverUrl) {
          throw new Error(coverData.error || 'Gagal mengunggah gambar sampul.');
        }
        finalCoverUrl = coverData.coverUrl;
      }

      if (!finalStreamUrl) {
        throw new Error('URL aliran audio tidak valid.');
      }

      const payload: MusicianUploadSubmitPayload = {
        title: cleanTitle,
        artistName: cleanArtist,
        album: cleanAlbum,
        genre: cleanGenre,
        mood: cleanMood,
        ...(cleanDesc ? { description: cleanDesc } : {}),
        releaseYear: cleanYear,
        durationSec: cleanDuration,
        bpm: cleanBpm,
        musicalKey: cleanKey,
        lyricsLrc: normalizedLrc,
        streamUrl: finalStreamUrl,
        ...(finalCoverUrl ? { coverUrl: finalCoverUrl } : {}),
        isPublished,
      };

      if (editingTrackId) {
        setSubmitStepLabel('Menyimpan perubahan rilisan...');
        await onUpdateMusicianTrack(editingTrackId, payload);
        setSuccessMsg(`Rilisan "${cleanTitle}" berhasil diperbarui.`);
      } else {
        setSubmitStepLabel('Menerbitkan rilisan ke Musicfy...');
        await onCreateMusicianTrack(payload);
        setSuccessMsg(
          isPublished
            ? `Lagu "${cleanTitle}" berhasil diunggah dan langsung dipublikasikan di Musicfy.`
            : `Draf lagu "${cleanTitle}" berhasil disimpan ke akun musisi Anda.`
        );
      }

      resetForm();
      setCatalogTab('mine');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Terjadi kesalahan saat mengunggah lagu.');
    } finally {
      setSubmitting(false);
      setSubmitStepLabel('');
    }
  };

  const communityPlayQueue = useMemo(
    () => filteredCommunityTracks.map(musicianTrackToPlayableTrack),
    [filteredCommunityTracks]
  );

  const myPlayQueue = useMemo(
    () => myMusicianTracks.map(musicianTrackToPlayableTrack),
    [myMusicianTracks]
  );

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="max-w-2xl">
          <h1 className="font-display text-2xl md:text-3xl font-bold text-neutral-900 dark:text-white tracking-tight">
            Portal Rilis & Upload Lagu Musisi
          </h1>
          <p className="mt-2 text-sm md:text-base text-neutral-600 dark:text-neutral-400">
            Unggah master rekaman lagu orisinal Anda, lengkapi sampul album serta lirik tersinkronisasi, dan publikasikan langsung agar pendengar Musicfy dapat memutar karya Anda.
          </p>
        </div>

        {/* Crisp Tabular Metrics Strip */}
        <div className="grid grid-cols-3 gap-3 shrink-0">
          <div className="px-4 py-3 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50/70 dark:bg-[#15171E]">
            <p className="text-xs text-neutral-500 dark:text-neutral-400">Lagu Saya</p>
            <p className="font-mono-tabular text-lg font-bold text-neutral-900 dark:text-white mt-0.5">
              {myMusicianTracks.length}
            </p>
          </div>
          <div className="px-4 py-3 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50/70 dark:bg-[#15171E]">
            <p className="text-xs text-neutral-500 dark:text-neutral-400">Tayang Publik</p>
            <p className="font-mono-tabular text-lg font-bold text-[#FF5A00] mt-0.5">
              {publishedCountMine}
            </p>
          </div>
          <div className="px-4 py-3 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50/70 dark:bg-[#15171E]">
            <p className="text-xs text-neutral-500 dark:text-neutral-400">Katalog Musisi</p>
            <p className="font-mono-tabular text-lg font-bold text-neutral-900 dark:text-white mt-0.5">
              {publishedMusicianTracks.length}
            </p>
          </div>
        </div>
      </div>

      {/* Sign-in Prompt Banner if Guest */}
      {!userId && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50/70 dark:bg-[#15171E]">
          <div>
            <p className="text-sm font-semibold text-neutral-900 dark:text-white">
              Masuk sebagai Musisi untuk Menerbitkan Lagu
            </p>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
              Gunakan akun Google Anda agar setiap lagu yang diunggah tersimpan aman dan dapat dikelola kapan saja.
            </p>
          </div>
          <button
            type="button"
            onClick={onRequireSignIn}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#FF5A00] hover:bg-[#E04F00] text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <LogIn className="w-4 h-4" />
            <span>Masuk dengan Google</span>
          </button>
        </div>
      )}

      {/* Upload / Edit Form */}
      <form
        onSubmit={handleSubmit}
        className="border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 sm:p-6 bg-white dark:bg-[#15171E] space-y-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-neutral-200 dark:border-neutral-800">
          <div>
            <h2 className="font-display text-lg font-bold text-neutral-900 dark:text-white">
              {editingTrackId ? 'Edit Detail Rilisan Lagu' : 'Unggah Rilisan Lagu Baru'}
            </h2>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
              Format audio: MP3, WAV, M4A, AAC, FLAC, atau OGG (maks. 30 MB).
            </p>
          </div>
          {editingTrackId && (
            <button
              type="button"
              onClick={resetForm}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-neutral-200 dark:border-neutral-700 text-xs font-medium text-neutral-700 dark:text-neutral-300 hover:border-[#FF5A00] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              <span>Batal Edit</span>
            </button>
          )}
        </div>

        {/* Hidden preview audio element */}
        {audioPreviewUrl && (
          <audio
            ref={previewAudioElRef}
            src={audioPreviewUrl}
            onEnded={() => setIsPreviewPlaying(false)}
            className="hidden"
          />
        )}

        {/* File Pickers Row */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Audio Master Picker */}
          <div className="lg:col-span-8 space-y-2">
            <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
              Berkas Audio Master {editingTrackId ? '(Opsional jika tidak diganti)' : '*'}
            </label>
            <input
              ref={audioInputRef}
              type="file"
              accept="audio/*,.mp3,.wav,.m4a,.ogg,.flac,.aac"
              onChange={(e) => void handleAudioPicked(e.target.files?.[0])}
              className="hidden"
            />
            {audioPreviewUrl ? (
              <div className="p-4 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-[#0D0E12] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <button
                    type="button"
                    onClick={handleTogglePreviewPlayback}
                    aria-label={isPreviewPlaying ? 'Jeda pratinjau audio' : 'Putar pratinjau audio'}
                    className="w-10 h-10 rounded-lg bg-[#FF5A00] hover:bg-[#E04F00] text-white flex items-center justify-center shrink-0 cursor-pointer transition-colors"
                  >
                    {isPreviewPlaying ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current" />}
                  </button>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-neutral-900 dark:text-white truncate">
                      {audioFile ? audioFile.name : 'Audio rilisan tersimpan'}
                    </p>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400 font-mono-tabular">
                      Durasi {formatTimeSec(detectedDurationSec)}
                      {audioFile ? ` · ${(audioFile.size / (1024 * 1024)).toFixed(2)} MB` : ''}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => audioInputRef.current?.click()}
                  className="px-3 py-1.5 rounded-lg border border-neutral-200 dark:border-neutral-700 text-xs font-semibold text-neutral-700 dark:text-neutral-300 hover:border-[#FF5A00] whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Ganti Audio
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => audioInputRef.current?.click()}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  void handleAudioPicked(e.dataTransfer.files?.[0]);
                }}
                className="w-full p-6 rounded-xl border-2 border-dashed border-neutral-300 dark:border-neutral-700 hover:border-[#FF5A00] bg-neutral-50/60 dark:bg-[#0D0E12]/60 text-center transition-colors cursor-pointer"
              >
                <UploadCloud className="w-7 h-7 mx-auto text-[#FF5A00] mb-2" />
                <p className="text-sm font-semibold text-neutral-800 dark:text-neutral-200">
                  Pilih atau seret file audio lagu Anda ke sini
                </p>
                <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">
                  MP3, WAV, M4A, FLAC, OGG · Maksimal 30 MB
                </p>
              </button>
            )}
          </div>

          {/* Cover Artwork Picker */}
          <div className="lg:col-span-4 space-y-2">
            <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
              Sampul Lagu / Artwork (Opsional)
            </label>
            <input
              ref={coverInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={(e) => handleCoverPicked(e.target.files?.[0])}
              className="hidden"
            />
            <div className="flex items-center gap-3 p-3 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50/60 dark:bg-[#0D0E12]/60">
              <div className="w-16 h-16 rounded-lg overflow-hidden bg-neutral-200 dark:bg-neutral-800 shrink-0 flex items-center justify-center">
                {coverPreviewUrl ? (
                  <img
                    src={coverPreviewUrl}
                    alt="Pratinjau sampul lagu"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <Disc3 className="w-6 h-6 text-neutral-400" />
                )}
              </div>
              <div className="min-w-0 flex-1 space-y-1.5">
                <button
                  type="button"
                  onClick={() => coverInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#15171E] text-xs font-semibold text-neutral-700 dark:text-neutral-200 hover:border-[#FF5A00] cursor-pointer"
                >
                  <ImageIcon className="w-3.5 h-3.5" />
                  <span>{coverPreviewUrl ? 'Ganti Gambar' : 'Pilih Sampul'}</span>
                </button>
                <p className="text-[11px] text-neutral-500 dark:text-neutral-400 truncate">
                  PNG, JPG, WebP · Rasio 1:1 disarankan
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Track Metadata Inputs */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1.5">
              Judul Lagu *
            </label>
            <input
              type="text"
              required
              maxLength={120}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Contoh: Senja di Ujung Kota"
              className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#0D0E12] text-sm text-neutral-900 dark:text-white focus:outline-none focus:border-[#FF5A00]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1.5">
              Nama Musisi / Band *
            </label>
            <input
              type="text"
              required
              maxLength={120}
              value={artistName}
              onChange={(e) => setArtistName(e.target.value)}
              placeholder="Contoh: Ruang Senja Collective"
              className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#0D0E12] text-sm text-neutral-900 dark:text-white focus:outline-none focus:border-[#FF5A00]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1.5">
              Album / EP
            </label>
            <input
              type="text"
              maxLength={120}
              value={album}
              onChange={(e) => setAlbum(e.target.value)}
              placeholder="Single"
              className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#0D0E12] text-sm text-neutral-900 dark:text-white focus:outline-none focus:border-[#FF5A00]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1.5">
              Genre
            </label>
            <select
              value={genre}
              onChange={(e) => setGenre(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#0D0E12] text-sm text-neutral-900 dark:text-white focus:outline-none focus:border-[#FF5A00]"
            >
              {MUSICIAN_GENRES.map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1.5">
              Nuansa / Mood
            </label>
            <select
              value={mood}
              onChange={(e) => setMood(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#0D0E12] text-sm text-neutral-900 dark:text-white focus:outline-none focus:border-[#FF5A00]"
            >
              {MOOD_OPTIONS.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1.5">
                Tahun
              </label>
              <input
                type="number"
                min={1950}
                max={2100}
                value={releaseYear}
                onChange={(e) => setReleaseYear(Number(e.target.value) || new Date().getFullYear())}
                className="w-full px-2.5 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#0D0E12] text-sm font-mono-tabular text-neutral-900 dark:text-white focus:outline-none focus:border-[#FF5A00]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1.5">
                BPM
              </label>
              <input
                type="number"
                min={40}
                max={240}
                value={bpm}
                onChange={(e) => setBpm(Number(e.target.value) || 100)}
                className="w-full px-2.5 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#0D0E12] text-sm font-mono-tabular text-neutral-900 dark:text-white focus:outline-none focus:border-[#FF5A00]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1.5">
                Nada
              </label>
              <select
                value={musicalKey}
                onChange={(e) => setMusicalKey(e.target.value)}
                className="w-full px-2 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#0D0E12] text-xs text-neutral-900 dark:text-white focus:outline-none focus:border-[#FF5A00]"
              >
                {KEY_OPTIONS.map((k) => (
                  <option key={k} value={k}>
                    {k}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* Description & Lyrics */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1.5">
              Cerita Lagu / Kredit Produksi (Opsional)
            </label>
            <textarea
              rows={4}
              maxLength={600}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Tuliskan inspirasi di balik lagu, kredit produser, penulis lirik, atau catatan rilis untuk pendengar..."
              className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#0D0E12] text-sm text-neutral-900 dark:text-white placeholder:text-neutral-400 focus:outline-none focus:border-[#FF5A00]"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1.5">
              Lirik Lagu (Opsional · Mendukung format LRC [mm:ss.00] atau teks per baris)
            </label>
            <textarea
              rows={4}
              maxLength={12000}
              value={lyricsText}
              onChange={(e) => setLyricsText(e.target.value)}
              placeholder={'[00:12.00] Langkah kaki menyusuri malam\n[00:18.50] Cahaya kota perlahan tenggelam\n(Atau ketik lirik per baris tanpa timestamp)'}
              className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#0D0E12] text-sm text-neutral-900 dark:text-white placeholder:text-neutral-400 focus:outline-none focus:border-[#FF5A00]"
            />
          </div>
        </div>

        {/* Visibility Switch & Submit */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-4 border-t border-neutral-200 dark:border-neutral-800">
          <div className="flex items-center gap-2 bg-neutral-100 dark:bg-[#0D0E12] p-1 rounded-xl w-fit">
            <button
              type="button"
              onClick={() => setIsPublished(true)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                isPublished
                  ? 'bg-[#FF5A00] text-white'
                  : 'text-neutral-600 dark:text-neutral-300 hover:text-neutral-900 dark:hover:text-white'
              }`}
            >
              <Eye className="w-3.5 h-3.5" />
              <span>Publikasikan ke Katalog</span>
            </button>
            <button
              type="button"
              onClick={() => setIsPublished(false)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                !isPublished
                  ? 'bg-neutral-900 dark:bg-white text-white dark:text-neutral-900'
                  : 'text-neutral-600 dark:text-neutral-300 hover:text-neutral-900 dark:hover:text-white'
              }`}
            >
              <EyeOff className="w-3.5 h-3.5" />
              <span>Simpan Draf</span>
            </button>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-[#FF5A00] hover:bg-[#E04F00] disabled:opacity-60 text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <UploadCloud className="w-4 h-4" />
            <span>
              {submitting
                ? submitStepLabel || 'Mengunggah...'
                : editingTrackId
                ? 'Simpan Perubahan'
                : isPublished
                ? 'Unggah & Publikasikan Lagu'
                : 'Simpan sebagai Draf'}
            </span>
          </button>
        </div>
      </form>

      {error && (
        <div className="p-4 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 text-sm text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {successMsg && (
        <div className="p-4 rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/30 text-sm text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
          <Check className="w-4 h-4 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* Uploaded Tracks Catalog & Management */}
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 rounded-xl bg-neutral-100 dark:bg-[#15171E] border border-neutral-200 dark:border-neutral-800 w-fit">
            <button
              type="button"
              onClick={() => setCatalogTab('mine')}
              className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                catalogTab === 'mine'
                  ? 'bg-[#FF5A00] text-white'
                  : 'text-neutral-600 dark:text-neutral-300 hover:text-neutral-900 dark:hover:text-white'
              }`}
            >
              Rilisan Saya ({myMusicianTracks.length})
            </button>
            <button
              type="button"
              onClick={() => setCatalogTab('community')}
              className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                catalogTab === 'community'
                  ? 'bg-[#FF5A00] text-white'
                  : 'text-neutral-600 dark:text-neutral-300 hover:text-neutral-900 dark:hover:text-white'
              }`}
            >
              Semua Rilisan Musisi ({publishedMusicianTracks.length})
            </button>
          </div>

          {catalogTab === 'community' && (
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Cari judul lagu atau musisi..."
                  className="pl-8 pr-3 py-2 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#15171E] text-xs text-neutral-900 dark:text-white focus:outline-none focus:border-[#FF5A00]"
                />
              </div>
              <select
                value={genreFilter}
                onChange={(e) => setGenreFilter(e.target.value)}
                className="px-3 py-2 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#15171E] text-xs text-neutral-900 dark:text-white focus:outline-none focus:border-[#FF5A00]"
              >
                {communityGenres.map((g) => (
                  <option key={g} value={g}>
                    {g === 'Semua' ? 'Semua Genre' : g}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {catalogTab === 'mine' ? (
          myMusicianTracks.length === 0 ? (
            <div className="border border-neutral-200 dark:border-neutral-800 rounded-2xl p-10 text-center bg-neutral-50/50 dark:bg-[#15171E]">
              <Music className="w-8 h-8 mx-auto text-neutral-400 mb-2" />
              <p className="text-sm font-semibold text-neutral-800 dark:text-neutral-200">
                Belum ada lagu yang Anda unggah
              </p>
              <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1 max-w-md mx-auto">
                {userId
                  ? 'Gunakan formulir di atas untuk mengunggah master audio perdana Anda dan merilisnya ke pendengar Musicfy.'
                  : 'Masuk dengan akun Google untuk mulai mengunggah dan mengelola rilisan lagu Anda.'}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {myMusicianTracks.map((item) => {
                const playable = musicianTrackToPlayableTrack(item);
                const isActive = currentTrackId === playable.id;
                const isBusy = busyTrackId === item.id;
                return (
                  <div
                    key={item.id}
                    className={`p-4 rounded-xl border transition-colors flex flex-col justify-between gap-3 ${
                      isActive
                        ? 'border-[#FF5A00] bg-[#FF5A00]/5'
                        : 'border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#15171E]'
                    }`}
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <img
                        src={playable.coverUrl}
                        alt={item.title}
                        referrerPolicy="no-referrer"
                        className="w-14 h-14 rounded-lg object-cover shrink-0"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-bold text-neutral-900 dark:text-white truncate">
                          {item.title}
                        </p>
                        <p className="text-xs text-neutral-600 dark:text-neutral-300 truncate">
                          {item.artistName}
                        </p>
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-neutral-500 dark:text-neutral-400 mt-1">
                          <span className={item.isPublished ? 'text-emerald-600 dark:text-emerald-400 font-semibold' : 'text-amber-600 dark:text-amber-400 font-semibold'}>
                            {item.isPublished ? 'Publik' : 'Draf'}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{item.genre}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono-tabular">{formatTimeSec(item.durationSec)}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono-tabular">{item.bpm} BPM</span>
                        </div>
                      </div>
                    </div>

                    {item.description && (
                      <p className="text-xs text-neutral-500 dark:text-neutral-400 line-clamp-2">
                        {item.description}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-neutral-100 dark:border-neutral-800">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onPlayTrack(playable, myPlayQueue)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#FF5A00] hover:bg-[#E04F00] text-white text-xs font-semibold cursor-pointer"
                        >
                          <Play className="w-3.5 h-3.5 fill-current" />
                          <span>Putar</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onAddToPlaylistClick(playable)}
                          aria-label="Tambah ke playlist"
                          className="p-1.5 rounded-lg border border-neutral-200 dark:border-neutral-700 text-neutral-600 dark:text-neutral-300 hover:border-[#FF5A00] hover:text-[#FF5A00] cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={async () => {
                            setBusyTrackId(item.id);
                            try {
                              await onUpdateMusicianTrack(item.id, { isPublished: !item.isPublished });
                            } finally {
                              setBusyTrackId(null);
                            }
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-neutral-200 dark:border-neutral-700 text-xs font-medium text-neutral-700 dark:text-neutral-300 hover:border-[#FF5A00] cursor-pointer"
                        >
                          {item.isPublished ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                          <span>{item.isPublished ? 'Jadikan Draf' : 'Publikasikan'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => startEditTrack(item)}
                          aria-label={`Edit ${item.title}`}
                          className="p-1.5 rounded-lg border border-neutral-200 dark:border-neutral-700 text-neutral-600 dark:text-neutral-300 hover:border-[#FF5A00] hover:text-[#FF5A00] cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        {confirmDeleteId === item.id ? (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={async () => {
                                setBusyTrackId(item.id);
                                try {
                                  await onDeleteMusicianTrack(item.id);
                                  setConfirmDeleteId(null);
                                  if (editingTrackId === item.id) resetForm();
                                } finally {
                                  setBusyTrackId(null);
                                }
                              }}
                              className="px-2.5 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold cursor-pointer"
                            >
                              Hapus
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-2 py-1.5 rounded-lg border border-neutral-200 dark:border-neutral-700 text-xs text-neutral-600 dark:text-neutral-300 cursor-pointer"
                            >
                              Batal
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(item.id)}
                            aria-label={`Hapus ${item.title}`}
                            className="p-1.5 rounded-lg border border-neutral-200 dark:border-neutral-700 text-neutral-500 hover:border-red-500 hover:text-red-500 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )
        ) : filteredCommunityTracks.length === 0 ? (
          <div className="border border-neutral-200 dark:border-neutral-800 rounded-2xl p-10 text-center bg-neutral-50/50 dark:bg-[#15171E]">
            <Music className="w-8 h-8 mx-auto text-neutral-400 mb-2" />
            <p className="text-sm font-semibold text-neutral-800 dark:text-neutral-200">
              Belum ada rilisan musisi yang cocok
            </p>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">
              Ubah kata kunci pencarian atau pilih genre lain untuk menjelajah rilisan komunitas.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {filteredCommunityTracks.map((item) => {
              const playable = musicianTrackToPlayableTrack(item);
              const isActive = currentTrackId === playable.id;
              return (
                <div
                  key={item.id}
                  className={`flex items-center justify-between gap-3 p-3.5 rounded-xl border transition-colors ${
                    isActive
                      ? 'border-[#FF5A00] bg-[#FF5A00]/5'
                      : 'border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#15171E]'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <img
                      src={playable.coverUrl}
                      alt={item.title}
                      loading="lazy"
                      decoding="async"
                      referrerPolicy="no-referrer"
                      className="w-12 h-12 rounded-lg object-cover shrink-0"
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-neutral-900 dark:text-white truncate">
                        {item.title}
                      </p>
                      <div className="flex items-center gap-1.5 text-xs text-neutral-500 dark:text-neutral-400 truncate">
                        <span className="truncate">{item.artistName}</span>
                        <span aria-hidden="true">·</span>
                        <span className="shrink-0">{item.genre}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-tabular shrink-0">{formatTimeSec(item.durationSec)}</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {onOpenVideoClip && (
                      <button
                        type="button"
                        onClick={() => onOpenVideoClip(playable, communityPlayQueue)}
                        title="Tampilkan Video Clip"
                        aria-label="Tampilkan Video Clip"
                        className="p-2 rounded-lg border border-neutral-200 dark:border-neutral-700 text-neutral-600 dark:text-neutral-300 hover:border-[#FF5A00] hover:text-[#FF5A00] cursor-pointer"
                      >
                        <Film className="w-4 h-4" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onAddToPlaylistClick(playable)}
                      aria-label="Tambah ke daftar putar"
                      className="p-2 rounded-lg border border-neutral-200 dark:border-neutral-700 text-neutral-600 dark:text-neutral-300 hover:border-[#FF5A00] hover:text-[#FF5A00] cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onPlayTrack(playable, communityPlayQueue)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#FF5A00] hover:bg-[#E04F00] text-white text-xs font-semibold cursor-pointer"
                    >
                      <Play className="w-3.5 h-3.5 fill-current" />
                      <span>Putar</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
});
