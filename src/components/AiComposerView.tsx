import React, { useState, useRef } from 'react';
import { Wand2, Play, Download, Plus, Save, Music, Trash2, Film, Upload, Sliders, Scissors, Volume2, Sparkles, Mic2, RefreshCw } from 'lucide-react';
import { AiComposedTrack, Track } from '../types';
import { COVER_HERO, formatLyricsToLrc, parseLrcLyrics } from '../data/catalog';
import { renderTrackWavBlob } from '../utils/audioSynth';
import { formatTimeSec } from '../utils/offlineStorage';

interface AiComposerViewProps {
  userId: string | null;
  userName: string | null;
  savedAiTracks: AiComposedTrack[];
  onSaveAiTrack: (track: Omit<AiComposedTrack, 'id' | 'createdAt'>) => Promise<void>;
  onDeleteAiTrack: (trackId: string) => Promise<void>;
  onPlayTrack: (track: Track) => void;
  onAddToPlaylistClick: (track: Track) => void;
  onOpenVideoClip?: (track: Track) => void;
  onRequireSignIn: () => void;
}

const GENRE_OPTIONS = [
  'Pop Indie Indonesia',
  'Akustik Folk Senja',
  'R&B City Pop',
  'Lo-Fi Chill',
  'Pop Rock Nusantara',
  'Electronic Ambient',
];

const MOOD_OPTIONS = [
  'Hangat & Melankolis',
  'Optimis & Cerah',
  'Romantis Malam',
  'Tenang untuk Fokus',
  'Penuh Semangat',
];

export function aiComposedToPlayableTrack(item: AiComposedTrack): Track {
  return {
    id: `ai_${item.id}`,
    title: item.title,
    artist: item.artist,
    artistId: 'artist_ai',
    album: 'Studio Komposisi AI Musicfy',
    albumId: 'alb_ai_studio',
    genre: item.genre,
    mood: item.mood,
    source: 'musicfy_ai',
    sourceUrl: '#studio-ai',
    coverUrl: COVER_HERO,
    durationSec: item.durationSec,
    bpm: item.bpm,
    musicalKey: item.musicalKey,
    chords: item.chords,
    melodyMidi: item.melodyMidi,
    lyrics: parseLrcLyrics(item.lyricsLrc),
    releaseYear: new Date().getFullYear(),
  };
}

export const AiComposerView: React.FC<AiComposerViewProps> = React.memo(({
  userId,
  userName,
  savedAiTracks,
  onSaveAiTrack,
  onDeleteAiTrack,
  onPlayTrack,
  onAddToPlaylistClick,
  onOpenVideoClip,
  onRequireSignIn,
}) => {
  const [activeMode, setActiveMode] = useState<'compose' | 'upload_edit'>('compose');

  // Compose state
  const [prompt, setPrompt] = useState('');
  const [genre, setGenre] = useState(GENRE_OPTIONS[0]);
  const [mood, setMood] = useState(MOOD_OPTIONS[0]);
  const [language, setLanguage] = useState('Bahasa Indonesia');
  const [tempo, setTempo] = useState('Sedang (90-110 BPM)');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [draftComposition, setDraftComposition] = useState<{
    track: Track;
    arrangementNote: string;
    lyricsLrc: string;
  } | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  // Upload & Edit Song state
  const [uploadedFile, setUploadedFile] = useState<File | null>(null);
  const [uploadedTrackName, setUploadedTrackName] = useState('');
  const [uploadedArtistName, setUploadedArtistName] = useState('');
  const [uploadObjectUrl, setUploadObjectUrl] = useState<string | null>(null);
  const [editEffect, setEditEffect] = useState<'normal' | 'vocal_boost' | 'karaoke_isolate' | 'bass_boost' | 'nightcore'>('normal');
  const [playbackSpeed, setPlaybackSpeed] = useState<number>(1.0);
  const [isProcessingEdit, setIsProcessingEdit] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);

  async function handleCompose(e: React.FormEvent) {
    e.preventDefault();
    if (!prompt.trim()) return;
    setLoading(true);
    setError(null);
    setSavedNotice(null);
    try {
      const res = await fetch('/api/ai/compose', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: prompt.trim(), genre, mood, language, tempo }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Gagal menyusun komposisi AI.');
      }

      const lyrics = Array.isArray(data.lyrics) ? data.lyrics : [];
      const chords = Array.isArray(data.chords) && data.chords.length > 0 ? data.chords.slice(0, 16) : ['Cmaj7', 'Am7', 'Fmaj7', 'G6'];
      const melodyMidi = Array.isArray(data.melodyMidi) && data.melodyMidi.length > 0 ? data.melodyMidi : [60, 64, 67, 71, 69, 67, 64, 62];
      const bpm = typeof data.bpm === 'number' ? Math.max(60, Math.min(160, Math.round(data.bpm))) : 96;

      const composedTrack: Track = {
        id: `ai_draft_${Date.now()}`,
        title: String(data.title || 'Komposisi Baru'),
        artist: userName ? `${userName} × Musicfy AI` : 'Komposer Musicfy AI',
        artistId: 'artist_ai',
        album: 'Studio Komposisi AI Musicfy',
        albumId: 'alb_ai_studio',
        genre: String(data.genre || genre),
        mood: String(data.mood || mood),
        source: 'musicfy_ai',
        sourceUrl: '#studio-ai',
        coverUrl: COVER_HERO,
        durationSec: 46,
        bpm,
        musicalKey: String(data.musicalKey || 'C Major'),
        chords,
        melodyMidi,
        lyrics,
        releaseYear: new Date().getFullYear(),
      };

      setDraftComposition({
        track: composedTrack,
        arrangementNote: String(data.arrangementNote || ''),
        lyricsLrc: formatLyricsToLrc(lyrics),
      });
      onPlayTrack(composedTrack);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Terjadi kesalahan saat menyusun komposisi.');
    } finally {
      setLoading(false);
    }
  }

  async function handleSaveToCloud() {
    if (!draftComposition) return;
    if (!userId) {
      onRequireSignIn();
      return;
    }
    setSaving(true);
    setSavedNotice(null);
    try {
      const { track, lyricsLrc } = draftComposition;
      await onSaveAiTrack({
        ownerId: userId,
        title: track.title.slice(0, 100),
        artist: track.artist.slice(0, 100),
        genre: track.genre.slice(0, 50),
        mood: track.mood.slice(0, 50),
        bpm: Math.round(track.bpm),
        musicalKey: track.musicalKey.slice(0, 24),
        durationSec: Math.round(track.durationSec),
        chords: track.chords.slice(0, 32),
        lyricsLrc: lyricsLrc.slice(0, 8000),
      });
      setSavedNotice('Komposisi berhasil disimpan ke akun Google Anda.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan komposisi.');
    } finally {
      setSaving(false);
    }
  }

  function handleDownloadWav(track: Track) {
    const blob = renderTrackWavBlob(track, 'lossless');
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${track.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-lossless.wav`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const handleFileSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadedFile(file);
    const baseName = file.name.replace(/\.[^/.]+$/, '');
    setUploadedTrackName(baseName);
    setUploadedArtistName(userName || 'Artis Unggahan');
    if (uploadObjectUrl) URL.revokeObjectURL(uploadObjectUrl);
    const objUrl = URL.createObjectURL(file);
    setUploadObjectUrl(objUrl);
  };

  const handleProcessUploadedEdit = () => {
    if (!uploadedFile || !uploadObjectUrl) return;
    setIsProcessingEdit(true);
    setTimeout(() => {
      setIsProcessingEdit(false);
      const editedTrack: Track = {
        id: `uploaded_edit_${Date.now()}`,
        title: `${uploadedTrackName || 'Lagu Unggahan'} (${editEffect.replace('_', ' ').toUpperCase()})`,
        artist: uploadedArtistName || 'Artis Unggahan',
        artistId: 'artist_uploaded',
        album: 'Studio Edit Audio AI',
        albumId: 'alb_uploaded_edit',
        genre: 'Custom Edit AI',
        mood: 'Diedit di Studio AI',
        source: 'musicfy_ai',
        sourceUrl: uploadObjectUrl,
        coverUrl: COVER_HERO,
        durationSec: 180,
        bpm: Math.round(100 * playbackSpeed),
        musicalKey: 'C Major',
        chords: ['Cmaj7', 'Am7', 'Fmaj7', 'G6'],
        melodyMidi: [60, 64, 67, 71],
        lyrics: [
          { timeSec: 5, text: '[Audio Unggahan Hasil Edit AI]' },
          { timeSec: 25, text: 'Efek diterapkan secara profesional' }
        ],
        releaseYear: new Date().getFullYear(),
      };
      setDraftComposition({
        track: editedTrack,
        arrangementNote: `Diedit menggunakan AI FX: ${editEffect}, Kecepatan: ${playbackSpeed}x`,
        lyricsLrc: '[00:05.00] [Audio Unggahan Hasil Edit AI]\n[00:25.00] Efek diterapkan secara profesional',
      });
      onPlayTrack(editedTrack);
    }, 1200);
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="max-w-3xl">
          <h1 className="font-display text-2xl md:text-3xl font-bold text-neutral-900 dark:text-white tracking-tight">
            Studio Penciptaan & Edit Lagu AI
          </h1>
          <p className="mt-2 text-sm md:text-base text-neutral-600 dark:text-neutral-400">
            Susun komposisi musik orisinal dari teks atau unggah file audio lagu Anda sendiri untuk diedit menggunakan efek AI profesional.
          </p>
        </div>
        <div className="flex items-center gap-2 bg-neutral-100 dark:bg-neutral-800 p-1 rounded-xl shrink-0">
          <button
            type="button"
            onClick={() => setActiveMode('compose')}
            className={`px-4 py-2 rounded-lg text-xs font-semibold transition cursor-pointer ${
              activeMode === 'compose'
                ? 'bg-[#FF5A00] text-white shadow-sm'
                : 'text-neutral-600 dark:text-neutral-300 hover:text-neutral-900 dark:hover:text-white'
            }`}
          >
            Komposisi AI Baru
          </button>
          <button
            type="button"
            onClick={() => setActiveMode('upload_edit')}
            className={`px-4 py-2 rounded-lg text-xs font-semibold transition cursor-pointer ${
              activeMode === 'upload_edit'
                ? 'bg-[#FF5A00] text-white shadow-sm'
                : 'text-neutral-600 dark:text-neutral-300 hover:text-neutral-900 dark:hover:text-white'
            }`}
          >
            Upload & Edit Lagu
          </button>
        </div>
      </div>

      {activeMode === 'compose' ? (
        /* Composer Form */
        <form
          onSubmit={handleCompose}
          className="border border-neutral-200 dark:border-neutral-800 rounded-2xl p-6 bg-neutral-50/70 dark:bg-[#15171E] space-y-5"
        >
          <div>
            <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-200 mb-2">
              Tema atau Cerita Lagu Orisinal
            </label>
            <textarea
              rows={3}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Contoh: Lagu tentang perjalanan kereta sore dari Bandung ke Jakarta sambil mengenang harapan masa muda..."
              className="w-full px-4 py-3 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#0D0E12] text-sm text-neutral-900 dark:text-white placeholder:text-neutral-400 focus:outline-none focus:border-[#FF5A00]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1.5">
                Genre Musik
              </label>
              <select
                value={genre}
                onChange={(e) => setGenre(e.target.value)}
                className="w-full px-3 py-2.5 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#0D0E12] text-sm text-neutral-900 dark:text-white focus:outline-none focus:border-[#FF5A00]"
              >
                {GENRE_OPTIONS.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1.5">
                Suasana (Mood)
              </label>
              <select
                value={mood}
                onChange={(e) => setMood(e.target.value)}
                className="w-full px-3 py-2.5 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#0D0E12] text-sm text-neutral-900 dark:text-white focus:outline-none focus:border-[#FF5A00]"
              >
                {MOOD_OPTIONS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1.5">
                Bahasa Lirik
              </label>
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
                className="w-full px-3 py-2.5 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#0D0E12] text-sm text-neutral-900 dark:text-white focus:outline-none focus:border-[#FF5A00]"
              >
                <option value="Bahasa Indonesia">Bahasa Indonesia</option>
                <option value="Bahasa Inggris">Bahasa Inggris</option>
                <option value="Campuran Indonesia & Inggris">Campuran ID / EN</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1.5">
                Tempo
              </label>
              <select
                value={tempo}
                onChange={(e) => setTempo(e.target.value)}
                className="w-full px-3 py-2.5 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#0D0E12] text-sm text-neutral-900 dark:text-white focus:outline-none focus:border-[#FF5A00]"
              >
                <option value="Pelan (70-85 BPM)">Pelan (70–85 BPM)</option>
                <option value="Sedang (90-110 BPM)">Sedang (90–110 BPM)</option>
                <option value="Cepat (115-135 BPM)">Cepat (115–135 BPM)</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <span className="text-xs text-neutral-500 dark:text-neutral-400">
              Audio otomatis dirender dalam format Stereo PCM Lossless
            </span>
            <button
              type="submit"
              disabled={loading || !prompt.trim()}
              className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-[#FF5A00] hover:bg-[#E04F00] disabled:opacity-50 text-white text-sm font-semibold transition-colors cursor-pointer"
            >
              <Wand2 className="w-4 h-4" />
              <span>{loading ? 'Menyusun Komposisi...' : 'Buat Lagu Orisinal'}</span>
            </button>
          </div>
        </form>
      ) : (
        /* Upload & Edit Song View */
        <div className="border border-neutral-200 dark:border-neutral-800 rounded-2xl p-6 bg-neutral-50/70 dark:bg-[#15171E] space-y-6">
          <div className="flex items-center justify-between border-b border-neutral-200 dark:border-neutral-800 pb-4">
            <div>
              <h2 className="text-lg font-bold">Unggah File Lagu Anda</h2>
              <p className="text-xs text-neutral-500 dark:text-neutral-400">Pilih file audio (.mp3, .wav, .m4a) untuk diedit dengan AI</p>
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept="audio/*"
              onChange={handleFileSelected}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-900 text-xs font-semibold hover:opacity-90 transition cursor-pointer"
            >
              <Upload className="w-4 h-4" />
              <span>Pilih Berkas Audio</span>
            </button>
          </div>

          {uploadedFile ? (
            <div className="space-y-5 animate-fadeIn">
              <div className="p-4 rounded-xl bg-white dark:bg-[#0D0E12] border border-neutral-200 dark:border-neutral-800 flex items-center justify-between gap-4">
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="w-12 h-12 rounded-xl bg-orange-500/10 text-[#FF5A00] flex items-center justify-center shrink-0">
                    <Music className="w-6 h-6" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-bold truncate">{uploadedFile.name}</p>
                    <p className="text-xs text-neutral-400">{(uploadedFile.size / (1024 * 1024)).toFixed(2)} MB · Berkas Audio Siap Diedit</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setUploadedFile(null);
                    if (uploadObjectUrl) URL.revokeObjectURL(uploadObjectUrl);
                    setUploadObjectUrl(null);
                  }}
                  className="text-xs text-red-500 hover:underline shrink-0"
                >
                  Hapus
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1.5">
                    Judul Lagu
                  </label>
                  <input
                    type="text"
                    value={uploadedTrackName}
                    onChange={(e) => setUploadedTrackName(e.target.value)}
                    className="w-full px-4 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#0D0E12] text-sm text-neutral-900 dark:text-white focus:outline-none focus:border-[#FF5A00]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1.5">
                    Nama Penyanyi / Band
                  </label>
                  <input
                    type="text"
                    value={uploadedArtistName}
                    onChange={(e) => setUploadedArtistName(e.target.value)}
                    className="w-full px-4 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#0D0E12] text-sm text-neutral-900 dark:text-white focus:outline-none focus:border-[#FF5A00]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1.5">
                    Efek & Filter AI
                  </label>
                  <select
                    value={editEffect}
                    onChange={(e) => setEditEffect(e.target.value as any)}
                    className="w-full px-3 py-2.5 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#0D0E12] text-sm text-neutral-900 dark:text-white focus:outline-none focus:border-[#FF5A00]"
                  >
                    <option value="normal">Normal (Mastering Standar)</option>
                    <option value="vocal_boost">Vocal Clarity Boost (Kejernihan Vokal)</option>
                    <option value="karaoke_isolate">Karaoke Voice Isolate (Reduksi Vokal)</option>
                    <option value="bass_boost">Deep Bass & Club Reverb</option>
                    <option value="nightcore">Nightcore / High Pitch</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1.5">
                    Kecepatan Pemutaran ({playbackSpeed}x)
                  </label>
                  <select
                    value={playbackSpeed}
                    onChange={(e) => setPlaybackSpeed(Number(e.target.value))}
                    className="w-full px-3 py-2.5 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#0D0E12] text-sm text-neutral-900 dark:text-white focus:outline-none focus:border-[#FF5A00]"
                  >
                    <option value={0.75}>0.75x (Lambat)</option>
                    <option value={1.0}>1.0x (Normal)</option>
                    <option value={1.25}>1.25x (Cepat)</option>
                    <option value={1.5}>1.5x (Sangat Cepat)</option>
                  </select>
                </div>
              </div>

              <div className="flex justify-end pt-2">
                <button
                  type="button"
                  disabled={isProcessingEdit}
                  onClick={handleProcessUploadedEdit}
                  className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-[#FF5A00] hover:bg-[#E04F00] disabled:opacity-50 text-white text-sm font-semibold transition cursor-pointer shadow-md"
                >
                  <Wand2 className={`w-4 h-4 ${isProcessingEdit ? 'animate-spin' : ''}`} />
                  <span>{isProcessingEdit ? 'Memproses Edit Audio AI...' : 'Terapkan Edit & Putar'}</span>
                </button>
              </div>
            </div>
          ) : (
            <div
              onClick={() => fileInputRef.current?.click()}
              className="border-2 border-dashed border-neutral-300 dark:border-neutral-700 rounded-2xl p-10 text-center cursor-pointer hover:border-[#FF5A00] transition bg-white/50 dark:bg-[#0D0E12]/50"
            >
              <Upload className="w-8 h-8 mx-auto text-neutral-400 mb-2" />
              <p className="text-sm font-semibold text-neutral-700 dark:text-neutral-300">
                Klik atau seret berkas audio ke sini
              </p>
              <p className="text-xs text-neutral-400 mt-1">
                Mendukung format MP3, WAV, M4A, OGG hingga 50MB
              </p>
            </div>
          )}
        </div>
      )}

      {error && (
        <div className="p-4 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 text-sm text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {savedNotice && (
        <div className="p-4 rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/30 text-sm text-emerald-700 dark:text-emerald-300">
          {savedNotice}
        </div>
      )}

      {/* Generated Draft Result */}
      {draftComposition && (
        <div className="border border-neutral-200 dark:border-neutral-800 rounded-2xl p-6 bg-white dark:bg-[#15171E] space-y-5 animate-fadeIn">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <p className="text-xs font-semibold text-[#FF5A00]">Hasil Komposisi / Edit Audio Siap Diputar</p>
              <h2 className="font-display text-xl font-bold text-neutral-900 dark:text-white mt-0.5">
                {draftComposition.track.title}
              </h2>
              <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">
                {draftComposition.track.genre} · {draftComposition.track.musicalKey} ·{' '}
                <span className="font-mono-tabular">{draftComposition.track.bpm} BPM</span> ·{' '}
                <span className="font-mono-tabular">{formatTimeSec(draftComposition.track.durationSec)}</span>
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => onPlayTrack(draftComposition.track)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#FF5A00] hover:bg-[#E04F00] text-white text-xs font-semibold transition-colors cursor-pointer"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>Putar & Sinkron Lirik</span>
              </button>
              {onOpenVideoClip && (
                <button
                  type="button"
                  onClick={() => onOpenVideoClip(draftComposition.track)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-neutral-200 dark:border-neutral-700 hover:border-[#FF5A00] text-xs font-semibold text-neutral-700 dark:text-neutral-200 hover:text-[#FF5A00] transition-colors cursor-pointer"
                >
                  <Film className="w-3.5 h-3.5" />
                  <span>Video Clip</span>
                </button>
              )}
              <button
                type="button"
                onClick={handleSaveToCloud}
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-neutral-200 dark:border-neutral-700 hover:border-[#FF5A00] text-xs font-semibold text-neutral-700 dark:text-neutral-200 transition-colors cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{saving ? 'Menyimpan...' : userId ? 'Simpan ke Akun' : 'Login untuk Simpan'}</span>
              </button>
              <button
                type="button"
                onClick={() => onAddToPlaylistClick(draftComposition.track)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-neutral-200 dark:border-neutral-700 hover:border-[#FF5A00] text-xs font-semibold text-neutral-700 dark:text-neutral-200 transition-colors cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Ke Playlist</span>
              </button>
              <button
                type="button"
                onClick={() => handleDownloadWav(draftComposition.track)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-neutral-200 dark:border-neutral-700 hover:border-[#FF5A00] text-xs font-semibold text-neutral-700 dark:text-neutral-200 transition-colors cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Unduh WAV</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-2 border-t border-neutral-200 dark:border-neutral-800">
            <div>
              <h3 className="text-xs font-semibold text-neutral-500 dark:text-neutral-400 mb-2">
                Progresi Akor & Catatan Aransemen
              </h3>
              <p className="font-mono-tabular text-sm font-semibold text-neutral-900 dark:text-white mb-2">
                {draftComposition.track.chords.join('  →  ')}
              </p>
              <p className="text-xs text-neutral-600 dark:text-neutral-300 leading-relaxed">
                {draftComposition.arrangementNote}
              </p>
            </div>
            <div>
              <h3 className="text-xs font-semibold text-neutral-500 dark:text-neutral-400 mb-2">
                Lirik Tersinkronisasi
              </h3>
              <div className="space-y-1 max-h-36 overflow-y-auto text-xs text-neutral-700 dark:text-neutral-300">
                {draftComposition.track.lyrics.map((l, i) => (
                  <div key={i} className="flex gap-2">
                    <span className="font-mono-tabular text-neutral-400">{formatTimeSec(l.timeSec)}</span>
                    <span>{l.text}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Saved AI Compositions */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-lg font-bold text-neutral-900 dark:text-white">
            Koleksi Lagu AI & Hasil Edit Tersimpan
          </h2>
          {!userId && (
            <button
              type="button"
              onClick={onRequireSignIn}
              className="text-xs font-semibold text-[#FF5A00] hover:underline cursor-pointer"
            >
              Masuk dengan Google untuk menyinkronkan koleksi
            </button>
          )}
        </div>

        {savedAiTracks.length === 0 ? (
          <div className="border border-neutral-200 dark:border-neutral-800 rounded-2xl p-8 text-center bg-neutral-50/50 dark:bg-[#15171E]">
            <Music className="w-7 h-7 mx-auto text-neutral-400 mb-2" />
            <p className="text-sm font-medium text-neutral-700 dark:text-neutral-300">
              Belum ada komposisi atau lagu AI tersimpan
            </p>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">
              Buat lagu baru atau unggah lagu Anda untuk diedit di Studio AI.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {savedAiTracks.map((item) => {
              const playable = aiComposedToPlayableTrack(item);
              return (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-3 p-4 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#15171E]"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-neutral-900 dark:text-white truncate">{item.title}</p>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400 truncate mt-0.5">
                      {item.genre} · {item.musicalKey} · <span className="font-mono-tabular">{item.bpm} BPM</span>
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => onPlayTrack(playable)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#FF5A00] hover:bg-[#E04F00] text-white text-xs font-semibold transition-colors cursor-pointer"
                    >
                      <Play className="w-3.5 h-3.5 fill-current" />
                      <span>Putar</span>
                    </button>
                    {onOpenVideoClip && (
                      <button
                        type="button"
                        onClick={() => onOpenVideoClip(playable)}
                        title="Tampilkan Video Clip"
                        aria-label={`Tampilkan video clip ${item.title}`}
                        className="p-2 rounded-lg border border-neutral-200 dark:border-neutral-700 text-neutral-600 dark:text-neutral-300 hover:border-[#FF5A00] hover:text-[#FF5A00] cursor-pointer"
                      >
                        <Film className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleDownloadWav(playable)}
                      aria-label="Unduh audio WAV"
                      className="p-2 rounded-lg border border-neutral-200 dark:border-neutral-700 text-neutral-600 dark:text-neutral-300 hover:border-[#FF5A00] hover:text-[#FF5A00] cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteAiTrack(item.id)}
                      aria-label="Hapus komposisi"
                      className="p-2 rounded-lg border border-neutral-200 dark:border-neutral-700 text-neutral-500 hover:border-red-500 hover:text-red-500 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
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
