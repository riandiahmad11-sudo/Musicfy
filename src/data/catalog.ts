import { Album, Artist, ArtistReleaseNotification, LyricLine, MusicSource, Track } from '../types';
import { encodeMediaRef } from '../utils/mediaCloak';

import heroMusicfyImg from '../assets/images/hero_musicfy_studio_1795342592900.jpg';
import albumViralImg from '../assets/images/album_viral_global_1795342592183.jpg';
import albumIndoPopImg from '../assets/images/album_indo_pop_1795342592890.jpg';
import albumIndoIndieImg from '../assets/images/album_indo_indie_1795342592535.jpg';
import albumAkustikImg from '../assets/images/album_akustik_senja_1795342592906.jpg';
import albumCityRnbImg from '../assets/images/album_city_rnb_1795342593269.jpg';

export const COVER_HERO = heroMusicfyImg;
export const COVER_VIRAL = albumViralImg;
export const COVER_INDO_POP = albumIndoPopImg;
export const COVER_INDO_INDIE = albumIndoIndieImg;
export const COVER_AKUSTIK = albumAkustikImg;
export const COVER_CITY_RNB = albumCityRnbImg;

export interface OttStation {
  id: string;
  name: string;
  subtitle: string;
  genre: string;
  coverUrl: string;
  trackIds: string[];
}

export function getSourceLabel(source: MusicSource): string {
  if (source === 'musicfy_ai') {
    return 'Studio AI Musicfy';
  }
  return 'Musicfy';
}

export const OTT_STATIONS: OttStation[] = [
  {
    id: 'ott_viral_id',
    name: 'Radio OTT: Viral Indonesia 24/7',
    subtitle: 'Siaran streaming internet non-stop berisi tangga lagu viral terkini tanpa jeda iklan radio konvensional.',
    genre: 'OTT Audio · Viral Hits',
    coverUrl: COVER_VIRAL,
    trackIds: ['trk_viral_satu_bulan', 'trk_viral_gala_bunga', 'trk_viral_sialan', 'trk_viral_komang', 'trk_viral_serana', 'trk_viral_tak_searah'],
  },
  {
    id: 'ott_indo_classics',
    name: 'Radio OTT: Senja Nusantara',
    subtitle: 'Aliran audio berkelanjutan dari musisi legendaris & kontemporer Indonesia dalam kualitas jernih.',
    genre: 'OTT Audio · Pop & Indie ID',
    coverUrl: COVER_INDO_POP,
    trackIds: ['trk_indo_hati_hati', 'trk_indo_evaluasi', 'trk_indo_bertaut', 'trk_indo_dan', 'trk_indo_tujuh_belas', 'trk_indo_kangen'],
  },
  {
    id: 'ott_malam_rnb',
    name: 'Radio OTT: Late Night R&B & Chill',
    subtitle: 'Frekuensi digital malam hari bertempo santai untuk fokus bekerja, belajar, atau berkendara.',
    genre: 'OTT Audio · R&B & Soul',
    coverUrl: COVER_CITY_RNB,
    trackIds: ['trk_indo_to_the_bone', 'trk_viral_die_with_a_smile', 'trk_viral_sialan', 'trk_indo_cincin', 'trk_indo_kenangan_manis'],
  },
];

export const AVAILABLE_GENRES = [
  'Pop Indonesia',
  'Indie Nusantara',
  'Akustik & Folk',
  'R&B & City Pop',
  'Pop Rock Klasik',
  'Viral Global',
  'Electronic Chill',
  'Balada Emosional',
];

export const ARTISTS: Artist[] = [
  {
    id: 'artist_tulus',
    name: 'Tulus',
    origin: 'Bandung, Indonesia',
    genre: 'Pop Indonesia',
    avatarUrl: COVER_AKUSTIK,
    monthlyListeners: '8.4 Juta pendengar/bulan',
  },
  {
    id: 'artist_hindia',
    name: 'Hindia',
    origin: 'Jakarta, Indonesia',
    genre: 'Indie Nusantara',
    avatarUrl: COVER_INDO_INDIE,
    monthlyListeners: '6.1 Juta pendengar/bulan',
  },
  {
    id: 'artist_bernadya',
    name: 'Bernadya',
    origin: 'Surabaya, Indonesia',
    genre: 'Balada Emosional',
    avatarUrl: COVER_INDO_POP,
    monthlyListeners: '11.2 Juta pendengar/bulan',
  },
  {
    id: 'artist_nadin',
    name: 'Nadin Amizah',
    origin: 'Bandung, Indonesia',
    genre: 'Akustik & Folk',
    avatarUrl: COVER_AKUSTIK,
    monthlyListeners: '5.8 Juta pendengar/bulan',
  },
  {
    id: 'artist_salpriadi',
    name: 'Sal Priadi',
    origin: 'Malang, Indonesia',
    genre: 'Indie Nusantara',
    avatarUrl: COVER_CITY_RNB,
    monthlyListeners: '7.5 Juta pendengar/bulan',
  },
  {
    id: 'artist_sheilaon7',
    name: 'Sheila On 7',
    origin: 'Yogyakarta, Indonesia',
    genre: 'Pop Rock Klasik',
    avatarUrl: COVER_INDO_POP,
    monthlyListeners: '6.9 Juta pendengar/bulan',
  },
  {
    id: 'artist_juicyluicy',
    name: 'Juicy Luicy',
    origin: 'Bandung, Indonesia',
    genre: 'R&B & City Pop',
    avatarUrl: COVER_CITY_RNB,
    monthlyListeners: '9.1 Juta pendengar/bulan',
  },
  {
    id: 'artist_pamungkas',
    name: 'Pamungkas',
    origin: 'Jakarta, Indonesia',
    genre: 'R&B & City Pop',
    avatarUrl: COVER_VIRAL,
    monthlyListeners: '4.9 Juta pendengar/bulan',
  },
];

interface SeedTrackInput {
  id: string;
  title: string;
  artist: string;
  artistId?: string;
  album: string;
  albumId: string;
  genre: string;
  mood: string;
  coverUrl: string;
  durationSec: number;
  bpm?: number;
  musicalKey?: string;
  releaseYear: number;
  isViral?: boolean;
  isIndonesianClassic?: boolean;
}

function makeCatalogTrack(input: SeedTrackInput): Track {
  return {
    id: input.id,
    title: input.title,
    artist: input.artist,
    artistId: input.artistId || 'artist_musicfy',
    album: input.album,
    albumId: input.albumId,
    genre: input.genre,
    mood: input.mood,
    source: 'musicfy_catalog',
    sourceUrl: '#musicfy',
    coverUrl: input.coverUrl,
    durationSec: input.durationSec,
    bpm: input.bpm ?? 92,
    musicalKey: input.musicalKey ?? 'C Major',
    chords: ['Cmaj7', 'Am7', 'Fmaj7', 'G6'],
    isViral: input.isViral,
    isIndonesianClassic: input.isIndonesianClassic,
    releaseYear: input.releaseYear,
    lyrics: [],
  };
}

const CORE_TRACKS: Track[] = [
  // --- LAGU VIRAL UTAMA (dengan referensi studio tersinkron) ---
  {
    id: 'trk_viral_satu_bulan',
    title: 'Satu Bulan',
    artist: 'Bernadya',
    artistId: 'artist_bernadya',
    album: 'Lagu Viral: Indonesia & Global Hits',
    albumId: 'alb_lagu_viral_id',
    genre: 'Balada Emosional',
    mood: 'Reflektif, Hangat, Emosional',
    source: 'musicfy_catalog',
    sourceUrl: '#musicfy',
    mediaRef: encodeMediaRef('7Jm2Il2U-c0'),
    coverUrl: COVER_VIRAL,
    durationSec: 199,
    bpm: 86,
    musicalKey: 'F Major',
    chords: ['Fmaj7', 'Dm7', 'Bbmaj7', 'C6', 'Fmaj7', 'Am7', 'Gm7', 'C7'],
    melodyMidi: [65, 69, 72, 70, 69, 67, 65, 69, 72, 74, 72, 70, 69, 67, 65, 64],
    isViral: true,
    releaseYear: 2024,
    lyrics: [],
  },
  {
    id: 'trk_viral_gala_bunga',
    title: 'Gala Bunga Matahari',
    artist: 'Sal Priadi',
    artistId: 'artist_salpriadi',
    album: 'Lagu Viral: Indonesia & Global Hits',
    albumId: 'alb_lagu_viral_id',
    genre: 'Indie Nusantara',
    mood: 'Puitis, Rindu, Hangat',
    source: 'musicfy_catalog',
    sourceUrl: '#musicfy',
    mediaRef: encodeMediaRef('AQpEIZ8dNcU'),
    coverUrl: COVER_VIRAL,
    durationSec: 328,
    bpm: 82,
    musicalKey: 'C Major',
    chords: ['Cmaj7', 'Em7', 'Am7', 'Fmaj7', 'Dm7', 'G6', 'Cmaj7', 'G7'],
    melodyMidi: [60, 64, 67, 71, 69, 67, 64, 62, 60, 64, 67, 72, 71, 69, 67, 64],
    isViral: true,
    releaseYear: 2024,
    lyrics: [],
  },
  {
    id: 'trk_viral_sialan',
    title: 'Sialan',
    artist: 'Juicy Luicy & Adrian Khalif',
    artistId: 'artist_juicyluicy',
    album: 'Lagu Viral: Indonesia & Global Hits',
    albumId: 'alb_lagu_viral_id',
    genre: 'R&B & City Pop',
    mood: 'Groovy, Nostalgia, Urban',
    source: 'musicfy_catalog',
    sourceUrl: '#musicfy',
    mediaRef: encodeMediaRef('x5t-83zjLK0'),
    coverUrl: COVER_CITY_RNB,
    durationSec: 245,
    bpm: 102,
    musicalKey: 'D Minor',
    chords: ['Dm7', 'Gm7', 'Cmaj7', 'Fmaj7', 'Bbmaj7', 'Em7', 'A7', 'Dm7'],
    melodyMidi: [62, 65, 69, 72, 70, 69, 67, 65, 62, 65, 69, 74, 72, 70, 69, 67],
    isViral: true,
    releaseYear: 2024,
    lyrics: [],
  },
  {
    id: 'trk_viral_komang',
    title: 'Komang',
    artist: 'Raim Laode',
    artistId: 'artist_salpriadi',
    album: 'Lagu Viral: Indonesia & Global Hits',
    albumId: 'alb_lagu_viral_id',
    genre: 'Pop Indonesia',
    mood: 'Romantis, Puitis, Teduh',
    source: 'musicfy_catalog',
    sourceUrl: '#musicfy',
    mediaRef: encodeMediaRef('0YQ0AuRwvXc'),
    coverUrl: COVER_AKUSTIK,
    durationSec: 223,
    bpm: 84,
    musicalKey: 'G Major',
    chords: ['Gmaj7', 'D6', 'Em7', 'Cmaj7', 'Am7', 'D7', 'Gmaj7', 'Bm7'],
    melodyMidi: [67, 71, 74, 72, 71, 69, 67, 64, 67, 71, 74, 76, 74, 71, 69, 67],
    isViral: true,
    releaseYear: 2023,
    lyrics: [],
  },
  {
    id: 'trk_viral_die_with_a_smile',
    title: 'Die With A Smile',
    artist: 'Lady Gaga & Bruno Mars',
    artistId: 'artist_pamungkas',
    album: 'Viral Global Hits & Late Night',
    albumId: 'alb_viral_global_chill',
    genre: 'Pop Soul Global',
    mood: 'Romantis, Klasik, Epik',
    source: 'musicfy_catalog',
    sourceUrl: '#musicfy',
    mediaRef: encodeMediaRef('kPa7bsKwL-c'),
    coverUrl: COVER_VIRAL,
    durationSec: 253,
    bpm: 105,
    musicalKey: 'A Major',
    chords: ['F#m7', 'Bm7', 'E7', 'Amaj7', 'Dmaj7', 'Bm7', 'C#7', 'F#m7'],
    melodyMidi: [69, 73, 76, 74, 73, 71, 69, 68, 69, 73, 76, 81, 78, 76, 73, 69],
    isViral: true,
    releaseYear: 2024,
    lyrics: [],
  },

  // --- ALBUM TERKENAL MUSISI INDONESIA (dengan referensi studio tersinkron) ---
  {
    id: 'trk_indo_hati_hati',
    title: 'Hati-Hati di Jalan',
    artist: 'Tulus',
    artistId: 'artist_tulus',
    album: 'Manusia',
    albumId: 'alb_tulus_manusia',
    genre: 'Pop Indonesia',
    mood: 'Syukur, Tenang, Ikhlas',
    source: 'musicfy_catalog',
    sourceUrl: '#musicfy',
    mediaRef: encodeMediaRef('_N6vSc_mT6I'),
    coverUrl: COVER_INDO_POP,
    durationSec: 243,
    bpm: 78,
    musicalKey: 'G Major',
    chords: ['Gmaj7', 'Bm7', 'Cmaj7', 'D6', 'Em7', 'Bm7', 'Am7', 'D7'],
    melodyMidi: [67, 71, 74, 72, 71, 69, 67, 66, 67, 71, 74, 76, 74, 72, 71, 67],
    isIndonesianClassic: true,
    releaseYear: 2022,
    lyrics: [],
  },
  {
    id: 'trk_indo_tujuh_belas',
    title: 'Tujuh Belas',
    artist: 'Tulus',
    artistId: 'artist_tulus',
    album: 'Manusia',
    albumId: 'alb_tulus_manusia',
    genre: 'Pop Indonesia',
    mood: 'Nostalgia, Optimis, Hangat',
    source: 'musicfy_catalog',
    sourceUrl: '#musicfy',
    mediaRef: encodeMediaRef('zswUe4xU-c8'),
    coverUrl: COVER_INDO_POP,
    durationSec: 256,
    bpm: 96,
    musicalKey: 'C Major',
    chords: ['Cmaj7', 'Fmaj7', 'Am7', 'G6', 'Cmaj7', 'Fmaj7', 'Dm7', 'G7'],
    melodyMidi: [60, 62, 64, 67, 69, 67, 64, 62, 64, 67, 69, 72, 71, 69, 67, 64],
    isIndonesianClassic: true,
    releaseYear: 2022,
    lyrics: [],
  },
  {
    id: 'trk_indo_evaluasi',
    title: 'Evaluasi',
    artist: 'Hindia',
    artistId: 'artist_hindia',
    album: 'Menari dengan Bayangan',
    albumId: 'alb_hindia_bayangan',
    genre: 'Indie Nusantara',
    mood: 'Motivasi, Jujur, Menguatkan',
    source: 'musicfy_catalog',
    sourceUrl: '#musicfy',
    mediaRef: encodeMediaRef('cWrSjCZ5AeE'),
    coverUrl: COVER_INDO_INDIE,
    durationSec: 211,
    bpm: 112,
    musicalKey: 'E Minor',
    chords: ['Em7', 'Cmaj7', 'Gmaj7', 'D6', 'Em7', 'Cmaj7', 'Am7', 'B7'],
    melodyMidi: [64, 67, 71, 74, 72, 71, 69, 67, 64, 67, 71, 76, 74, 72, 71, 69],
    isIndonesianClassic: true,
    releaseYear: 2019,
    lyrics: [],
  },
  {
    id: 'trk_indo_cincin',
    title: 'Cincin',
    artist: 'Hindia',
    artistId: 'artist_hindia',
    album: 'Lagipula Hidup Akan Berakhir',
    albumId: 'alb_hindia_bayangan',
    genre: 'Indie Nusantara',
    mood: 'Intim, Manis, Realistis',
    source: 'musicfy_catalog',
    sourceUrl: '#musicfy',
    mediaRef: encodeMediaRef('S0Kez6MERGE'),
    coverUrl: COVER_INDO_INDIE,
    durationSec: 267,
    bpm: 94,
    musicalKey: 'D Major',
    chords: ['Dmaj7', 'Bm7', 'Gmaj7', 'A6', 'Dmaj7', 'F#m7', 'Em7', 'A7'],
    melodyMidi: [62, 66, 69, 73, 71, 69, 67, 66, 62, 66, 69, 74, 73, 71, 69, 66],
    isIndonesianClassic: true,
    releaseYear: 2023,
    lyrics: [],
  },
  {
    id: 'trk_indo_bertaut',
    title: 'Bertaut',
    artist: 'Nadin Amizah',
    artistId: 'artist_nadin',
    album: 'Selamat Ulang Tahun',
    albumId: 'alb_nadin_ulang_tahun',
    genre: 'Akustik & Folk',
    mood: 'Puitis, Syahdu, Penuh Kasih',
    source: 'musicfy_catalog',
    sourceUrl: '#musicfy',
    mediaRef: encodeMediaRef('HyhLsy6b0XI'),
    coverUrl: COVER_AKUSTIK,
    durationSec: 321,
    bpm: 74,
    musicalKey: 'C Major',
    chords: ['Cmaj7', 'G6', 'Am7', 'Fmaj7', 'Dm7', 'G6', 'Cmaj7', 'Fmaj7'],
    melodyMidi: [60, 64, 67, 65, 64, 62, 60, 59, 60, 64, 67, 69, 67, 65, 64, 60],
    isIndonesianClassic: true,
    releaseYear: 2020,
    lyrics: [],
  },
  {
    id: 'trk_indo_dan',
    title: 'Dan...',
    artist: 'Sheila On 7',
    artistId: 'artist_sheilaon7',
    album: 'Sheila On 7',
    albumId: 'alb_so7_klasik',
    genre: 'Pop Rock Klasik',
    mood: 'Nostalgia, Klasik, Sing-Along',
    source: 'musicfy_catalog',
    sourceUrl: '#musicfy',
    mediaRef: encodeMediaRef('IWvo2fld3s4'),
    coverUrl: COVER_AKUSTIK,
    durationSec: 290,
    bpm: 98,
    musicalKey: 'A Major',
    chords: ['Amaj7', 'F#m7', 'Dmaj7', 'E6', 'Amaj7', 'C#m7', 'Bm7', 'E7'],
    melodyMidi: [69, 73, 76, 74, 73, 71, 69, 68, 69, 73, 76, 78, 76, 74, 73, 69],
    isIndonesianClassic: true,
    releaseYear: 1999,
    lyrics: [],
  },
  {
    id: 'trk_indo_to_the_bone',
    title: 'To the Bone',
    artist: 'Pamungkas',
    artistId: 'artist_pamungkas',
    album: 'Flying Solo',
    albumId: 'alb_pamungkas_solo',
    genre: 'R&B & City Pop',
    mood: 'Romantis, Soulful, Malam',
    source: 'musicfy_catalog',
    sourceUrl: '#musicfy',
    mediaRef: encodeMediaRef('NbPekwExRyM'),
    coverUrl: COVER_CITY_RNB,
    durationSec: 344,
    bpm: 88,
    musicalKey: 'F Major',
    chords: ['Bbmaj7', 'C6', 'Am7', 'Dm7', 'Gm7', 'C7', 'Fmaj7', 'F7'],
    melodyMidi: [65, 69, 72, 70, 69, 67, 65, 64, 65, 69, 72, 74, 72, 70, 69, 65],
    isIndonesianClassic: true,
    releaseYear: 2019,
    lyrics: [],
  },
];

// 48+ tambahan lagu viral agar Album Rekomendasi Lagu Viral berisi >50 lagu (52 lagu total)
const EXTRA_VIRAL_SEEDS: SeedTrackInput[] = [
  { id: 'trk_viral_untungnya', title: 'Untungnya, Hidup Harus Tetap Berjalan', artist: 'Bernadya', artistId: 'artist_bernadya', album: 'Sialnya, Hidup Harus Tetap Berjalan', albumId: 'alb_lagu_viral_id', genre: 'Balada Emosional', mood: 'Harapan, Hangat', coverUrl: COVER_VIRAL, durationSec: 183, releaseYear: 2024, isViral: true },
  { id: 'trk_viral_kata_mereka', title: 'Kata Mereka Ini Berlebihan', artist: 'Bernadya', artistId: 'artist_bernadya', album: 'Sialnya, Hidup Harus Tetap Berjalan', albumId: 'alb_lagu_viral_id', genre: 'Balada Emosional', mood: 'Galau, Akustik', coverUrl: COVER_VIRAL, durationSec: 192, releaseYear: 2024, isViral: true },
  { id: 'trk_viral_lama_lama', title: 'Lama-Lama', artist: 'Bernadya', artistId: 'artist_bernadya', album: 'Sialnya, Hidup Harus Tetap Berjalan', albumId: 'alb_lagu_viral_id', genre: 'Pop Indonesia', mood: 'Sendu, Intim', coverUrl: COVER_INDO_POP, durationSec: 184, releaseYear: 2024, isViral: true },
  { id: 'trk_viral_apa_mungkin', title: 'Apa Mungkin', artist: 'Bernadya', artistId: 'artist_bernadya', album: 'Terlintas', albumId: 'alb_lagu_viral_id', genre: 'Balada Emosional', mood: 'Melankolis', coverUrl: COVER_VIRAL, durationSec: 229, releaseYear: 2023, isViral: true },
  { id: 'trk_viral_sial', title: 'Sial', artist: 'Mahalini', album: 'fábula', albumId: 'alb_lagu_viral_id', genre: 'Pop Indonesia', mood: 'Dramatis, Emosional', coverUrl: COVER_INDO_POP, durationSec: 244, releaseYear: 2023, isViral: true },
  { id: 'trk_viral_mati_matian', title: 'Mati-Matian', artist: 'Mahalini', album: 'Mati-Matian', albumId: 'alb_lagu_viral_id', genre: 'Pop Indonesia', mood: 'Galau, Kuat', coverUrl: COVER_INDO_POP, durationSec: 243, releaseYear: 2024, isViral: true },
  { id: 'trk_viral_kisah_sempurna', title: 'Kisah Sempurna', artist: 'Mahalini', album: 'fábula', albumId: 'alb_lagu_viral_id', genre: 'Pop Indonesia', mood: 'Romantis', coverUrl: COVER_INDO_POP, durationSec: 276, releaseYear: 2022, isViral: true },
  { id: 'trk_viral_sang_dewi', title: 'Sang Dewi', artist: 'Lyodra & Andi Rianto', album: 'Sang Dewi', albumId: 'alb_lagu_viral_id', genre: 'Pop Indonesia', mood: 'Megah, Orkestra', coverUrl: COVER_VIRAL, durationSec: 263, releaseYear: 2022, isViral: true },
  { id: 'trk_viral_pesan_terakhir', title: 'Pesan Terakhir', artist: 'Lyodra', album: 'Lyodra', albumId: 'alb_lagu_viral_id', genre: 'Balada Emosional', mood: 'Syahdu', coverUrl: COVER_INDO_POP, durationSec: 256, releaseYear: 2021, isViral: true },
  { id: 'trk_viral_tak_dianggap', title: 'Tak Dianggap', artist: 'Lyodra', album: 'Tak Dianggap', albumId: 'alb_lagu_viral_id', genre: 'Balada Emosional', mood: 'Sendu', coverUrl: COVER_VIRAL, durationSec: 218, releaseYear: 2023, isViral: true },
  { id: 'trk_viral_usai', title: 'Usai', artist: 'Tiara Andini', album: 'Usai', albumId: 'alb_lagu_viral_id', genre: 'Pop Indonesia', mood: 'Ikhlas, Sendu', coverUrl: COVER_INDO_POP, durationSec: 218, releaseYear: 2022, isViral: true },
  { id: 'trk_viral_janji_setia', title: 'Janji Setia', artist: 'Tiara Andini', album: 'Tiara Andini', albumId: 'alb_lagu_viral_id', genre: 'Pop Indonesia', mood: 'Romantis', coverUrl: COVER_INDO_POP, durationSec: 260, releaseYear: 2021, isViral: true },
  { id: 'trk_viral_kupu_kupu', title: 'Kupu-Kupu', artist: 'Tiara Andini', album: 'Kupu-Kupu', albumId: 'alb_lagu_viral_id', genre: 'R&B & City Pop', mood: 'Cerah, Groovy', coverUrl: COVER_CITY_RNB, durationSec: 245, releaseYear: 2024, isViral: true },
  { id: 'trk_viral_penjaga_hati', title: 'Penjaga Hati', artist: 'Nadhif Basalamah', album: 'Nadhif', albumId: 'alb_lagu_viral_id', genre: 'Akustik & Folk', mood: 'Hangat, Romantis', coverUrl: COVER_AKUSTIK, durationSec: 260, releaseYear: 2023, isViral: true },
  { id: 'trk_viral_somebodys_pleasure', title: "Somebody's Pleasure", artist: 'Aziz Hedra', album: 'Lesson Learned', albumId: 'alb_lagu_viral_id', genre: 'R&B & City Pop', mood: 'Soulful, Malam', coverUrl: COVER_CITY_RNB, durationSec: 224, releaseYear: 2023, isViral: true },
  { id: 'trk_viral_jiwa_yang_bersedih', title: 'Jiwa Yang Bersedih', artist: 'Ghea Indrawari', album: 'Berdamai', albumId: 'alb_lagu_viral_id', genre: 'Akustik & Folk', mood: 'Menenangkan', coverUrl: COVER_AKUSTIK, durationSec: 280, releaseYear: 2023, isViral: true },
  { id: 'trk_viral_satu_satu', title: 'Satu-Satu', artist: 'Idgitaf', album: 'Mengudara', albumId: 'alb_lagu_viral_id', genre: 'Indie Nusantara', mood: 'Jujur, Tulus', coverUrl: COVER_INDO_INDIE, durationSec: 235, releaseYear: 2023, isViral: true },
  { id: 'trk_viral_serana', title: 'Serana', artist: 'For Revenge', album: 'Perayaan Patah Hati', albumId: 'alb_lagu_viral_id', genre: 'Pop Rock Klasik', mood: 'Emosional, Rock', coverUrl: COVER_INDO_INDIE, durationSec: 252, releaseYear: 2020, isViral: true },
  { id: 'trk_viral_lampu_kuning', title: 'Lampu Kuning', artist: 'Juicy Luicy', artistId: 'artist_juicyluicy', album: 'Nonfiksi', albumId: 'alb_lagu_viral_id', genre: 'Pop Indonesia', mood: 'Galau, R&B', coverUrl: COVER_CITY_RNB, durationSec: 233, releaseYear: 2024, isViral: true },
  { id: 'trk_viral_lantas', title: 'Lantas', artist: 'Juicy Luicy', artistId: 'artist_juicyluicy', album: 'Sentimental', albumId: 'alb_lagu_viral_id', genre: 'R&B & City Pop', mood: 'Nostalgia', coverUrl: COVER_CITY_RNB, durationSec: 234, releaseYear: 2020, isViral: true },
  { id: 'trk_viral_tampar', title: 'Tampar', artist: 'Juicy Luicy', artistId: 'artist_juicyluicy', album: 'Nonfiksi', albumId: 'alb_lagu_viral_id', genre: 'Pop Indonesia', mood: 'Groovy, Emosional', coverUrl: COVER_CITY_RNB, durationSec: 215, releaseYear: 2022, isViral: true },
  { id: 'trk_viral_asmalibrasi', title: 'Asmalibrasi', artist: 'Soegi Bornean', album: 'Atma', albumId: 'alb_lagu_viral_id', genre: 'Akustik & Folk', mood: 'Puitis, Tenang', coverUrl: COVER_AKUSTIK, durationSec: 254, releaseYear: 2019, isViral: true },
  { id: 'trk_viral_tak_searah', title: 'Tak Segampang Itu', artist: 'Anggi Marito', album: 'Tak Segampang Itu', albumId: 'alb_lagu_viral_id', genre: 'Balada Emosional', mood: 'Syahdu', coverUrl: COVER_INDO_POP, durationSec: 230, releaseYear: 2022, isViral: true },
  { id: 'trk_viral_rumah_singgah', title: 'Rumah Singgah', artist: 'Fabio Asher', album: 'Rumah Singgah', albumId: 'alb_lagu_viral_id', genre: 'Balada Emosional', mood: 'Pilu, Hangat', coverUrl: COVER_INDO_POP, durationSec: 249, releaseYear: 2022, isViral: true },
  { id: 'trk_viral_bertahan_terluka', title: 'Bertahan Terluka', artist: 'Fabio Asher', album: 'Bertahan Terluka', albumId: 'alb_lagu_viral_id', genre: 'Pop Indonesia', mood: 'Melankolis', coverUrl: COVER_VIRAL, durationSec: 252, releaseYear: 2022, isViral: true },
  { id: 'trk_viral_bermuara', title: 'Bermuara', artist: 'Rizky Febian & Mahalini', album: 'Bermuara', albumId: 'alb_lagu_viral_id', genre: 'Pop Indonesia', mood: 'Romantis, Duet', coverUrl: COVER_INDO_POP, durationSec: 222, releaseYear: 2024, isViral: true },
  { id: 'trk_viral_hingga_tua', title: 'Hingga Tua Bersama', artist: 'Rizky Febian', album: 'Hingga Tua Bersama', albumId: 'alb_lagu_viral_id', genre: 'Pop Indonesia', mood: 'Romantis', coverUrl: COVER_INDO_POP, durationSec: 245, releaseYear: 2021, isViral: true },
  { id: 'trk_viral_sisa_rasa', title: 'Sisa Rasa', artist: 'Mahalini', album: 'fábula', albumId: 'alb_lagu_viral_id', genre: 'Balada Emosional', mood: 'Emosional', coverUrl: COVER_INDO_POP, durationSec: 254, releaseYear: 2021, isViral: true },
  { id: 'trk_viral_kompas_rindu', title: 'Runtuh', artist: 'Feby Putri & Fiersa Besari', album: 'Riuh', albumId: 'alb_lagu_viral_id', genre: 'Akustik & Folk', mood: 'Teduh, Reflektif', coverUrl: COVER_AKUSTIK, durationSec: 224, releaseYear: 2021, isViral: true },
  { id: 'trk_viral_mesin_waktu', title: 'Mesin Waktu', artist: 'Budi Doremi', album: 'Mesin Waktu', albumId: 'alb_lagu_viral_id', genre: 'Pop Indonesia', mood: 'Nostalgia, Hangat', coverUrl: COVER_INDO_POP, durationSec: 254, releaseYear: 2021, isViral: true },
  { id: 'trk_viral_tak_ingin_usai', title: 'Tak Ingin Usai', artist: 'Keisya Levronka', album: 'Levitation', albumId: 'alb_lagu_viral_id', genre: 'Balada Emosional', mood: 'Dramatis', coverUrl: COVER_VIRAL, durationSec: 279, releaseYear: 2022, isViral: true },
  { id: 'trk_viral_tertawan_hati', title: 'Tertawan Hati', artist: 'Awdella', album: 'Tertawan Hati', albumId: 'alb_lagu_viral_id', genre: 'Balada Emosional', mood: 'Galau', coverUrl: COVER_VIRAL, durationSec: 238, releaseYear: 2022, isViral: true },
  { id: 'trk_viral_menyesal', title: 'Menyesal', artist: 'Yovie Widianto, Lyodra, Tiara Andini, Ziva Magnolya', album: 'Menyesal', albumId: 'alb_lagu_viral_id', genre: 'Pop Indonesia', mood: 'Harmoni Vokal', coverUrl: COVER_INDO_POP, durationSec: 227, releaseYear: 2023, isViral: true },
  { id: 'trk_viral_hilang_tanpa_bilang', title: 'Hilang Tanpa Bilang', artist: 'Meiska', album: 'Hanya Kamu', albumId: 'alb_lagu_viral_id', genre: 'Pop Indonesia', mood: 'Sendu', coverUrl: COVER_VIRAL, durationSec: 239, releaseYear: 2022, isViral: true },
  { id: 'trk_viral_muncul_senja', title: 'Zona Nyaman', artist: 'Fourtwnty', album: 'Lelaku', albumId: 'alb_lagu_viral_id', genre: 'Indie Nusantara', mood: 'Santai, Sore', coverUrl: COVER_INDO_INDIE, durationSec: 256, releaseYear: 2017, isViral: true },
  { id: 'trk_viral_kita_bikin_romantis', title: 'Kita Bikin Romantis', artist: 'MALIQ & D\'Essentials', album: 'Can Machines Fall In Love?', albumId: 'alb_lagu_viral_id', genre: 'R&B & City Pop', mood: 'Ceria, Romantis', coverUrl: COVER_CITY_RNB, durationSec: 229, releaseYear: 2024, isViral: true },
  { id: 'trk_viral_aduh', title: 'Aduh', artist: 'MALIQ & D\'Essentials', album: 'Can Machines Fall In Love?', albumId: 'alb_lagu_viral_id', genre: 'R&B & City Pop', mood: 'Groovy, Hangat', coverUrl: COVER_CITY_RNB, durationSec: 236, releaseYear: 2023, isViral: true },
  { id: 'trk_viral_apt', title: 'APT.', artist: 'ROSÉ & Bruno Mars', album: 'rosie', albumId: 'alb_viral_global_chill', genre: 'Viral Global', mood: 'Enerjik, Pop Rock', coverUrl: COVER_VIRAL, durationSec: 170, releaseYear: 2024, isViral: true },
  { id: 'trk_viral_birds_feather', title: 'BIRDS OF A FEATHER', artist: 'Billie Eilish', album: 'HIT ME HARD AND SOFT', albumId: 'alb_viral_global_chill', genre: 'Viral Global', mood: 'Hangat, Dreamy', coverUrl: COVER_VIRAL, durationSec: 210, releaseYear: 2024, isViral: true },
  { id: 'trk_viral_espresso', title: 'Espresso', artist: 'Sabrina Carpenter', album: "Short n' Sweet", albumId: 'alb_viral_global_chill', genre: 'Viral Global', mood: 'Ceria, Funky', coverUrl: COVER_CITY_RNB, durationSec: 175, releaseYear: 2024, isViral: true },
  { id: 'trk_viral_beautiful_things', title: 'Beautiful Things', artist: 'Benson Boone', album: 'Fireworks & Rollerblades', albumId: 'alb_viral_global_chill', genre: 'Viral Global', mood: 'Epik, Emosional', coverUrl: COVER_VIRAL, durationSec: 180, releaseYear: 2024, isViral: true },
  { id: 'trk_viral_lose_control', title: 'Lose Control', artist: 'Teddy Swims', album: "I've Tried Everything But Therapy", albumId: 'alb_viral_global_chill', genre: 'Pop Soul Global', mood: 'Soulful', coverUrl: COVER_CITY_RNB, durationSec: 210, releaseYear: 2023, isViral: true },
  { id: 'trk_viral_that_so_true', title: "That's So True", artist: 'Gracie Abrams', album: 'The Secret of Us', albumId: 'alb_viral_global_chill', genre: 'Viral Global', mood: 'Pop Indie', coverUrl: COVER_VIRAL, durationSec: 166, releaseYear: 2024, isViral: true },
  { id: 'trk_viral_blue', title: 'blue', artist: 'yung kai', album: 'blue', albumId: 'alb_viral_global_chill', genre: 'Viral Global', mood: 'Tenang, Romantis', coverUrl: COVER_AKUSTIK, durationSec: 214, releaseYear: 2024, isViral: true },
  { id: 'trk_viral_seasons', title: 'seasons', artist: 'wave to earth', album: 'summer flows 0.02', albumId: 'alb_viral_global_chill', genre: 'Electronic Chill', mood: 'Dreamy, Indie', coverUrl: COVER_CITY_RNB, durationSec: 256, releaseYear: 2020, isViral: true },
  { id: 'trk_viral_snooze', title: 'Snooze', artist: 'SZA', album: 'SOS', albumId: 'alb_viral_global_chill', genre: 'R&B & City Pop', mood: 'R&B Malam', coverUrl: COVER_CITY_RNB, durationSec: 202, releaseYear: 2022, isViral: true },
  { id: 'trk_viral_end_of_beginning', title: 'End of Beginning', artist: 'Djo', album: 'DECIDE', albumId: 'alb_viral_global_chill', genre: 'Viral Global', mood: 'Synth Nostalgia', coverUrl: COVER_VIRAL, durationSec: 159, releaseYear: 2022, isViral: true },
  { id: 'trk_viral_from_the_start', title: 'From The Start', artist: 'Laufey', album: 'Bewitched', albumId: 'alb_viral_global_chill', genre: 'R&B & City Pop', mood: 'Bossa Jazz', coverUrl: COVER_AKUSTIK, durationSec: 170, releaseYear: 2023, isViral: true },
];

// 48+ tambahan lagu album terkenal musisi Indonesia agar Album Terkenal Musisi Indonesia juga >50 lagu (55 lagu total)
const EXTRA_INDO_SEEDS: SeedTrackInput[] = [
  // Tulus — Manusia & Monokrom
  { id: 'trk_indo_interaksi', title: 'Interaksi', artist: 'Tulus', artistId: 'artist_tulus', album: 'Manusia', albumId: 'alb_tulus_manusia', genre: 'Pop Indonesia', mood: 'Hangat, Reflektif', coverUrl: COVER_INDO_POP, durationSec: 171, releaseYear: 2022, isIndonesianClassic: true },
  { id: 'trk_indo_diri', title: 'Diri', artist: 'Tulus', artistId: 'artist_tulus', album: 'Manusia', albumId: 'alb_tulus_manusia', genre: 'Pop Indonesia', mood: 'Menenangkan', coverUrl: COVER_INDO_POP, durationSec: 213, releaseYear: 2022, isIndonesianClassic: true },
  { id: 'trk_indo_monokrom', title: 'Monokrom', artist: 'Tulus', artistId: 'artist_tulus', album: 'Monokrom', albumId: 'alb_tulus_manusia', genre: 'Pop Indonesia', mood: 'Syukur, Cerah', coverUrl: COVER_INDO_POP, durationSec: 214, releaseYear: 2016, isIndonesianClassic: true },
  { id: 'trk_indo_ruang_sendiri', title: 'Ruang Sendiri', artist: 'Tulus', artistId: 'artist_tulus', album: 'Monokrom', albumId: 'alb_tulus_manusia', genre: 'Pop Indonesia', mood: 'Tenang', coverUrl: COVER_INDO_POP, durationSec: 267, releaseYear: 2016, isIndonesianClassic: true },
  { id: 'trk_indo_pamit', title: 'Pamit', artist: 'Tulus', artistId: 'artist_tulus', album: 'Monokrom', albumId: 'alb_tulus_manusia', genre: 'Pop Indonesia', mood: 'Orkestra, Emosional', coverUrl: COVER_INDO_POP, durationSec: 244, releaseYear: 2016, isIndonesianClassic: true },
  { id: 'trk_indo_sepatu', title: 'Sepatu', artist: 'Tulus', artistId: 'artist_tulus', album: 'Gajah', albumId: 'alb_tulus_manusia', genre: 'Pop Indonesia', mood: 'Klasik, Jazz Pop', coverUrl: COVER_INDO_POP, durationSec: 229, releaseYear: 2014, isIndonesianClassic: true },

  // Hindia — Menari dengan Bayangan & Lagipula Hidup Akan Berakhir
  { id: 'trk_indo_secukupnya', title: 'Secukupnya', artist: 'Hindia', artistId: 'artist_hindia', album: 'Menari dengan Bayangan', albumId: 'alb_hindia_bayangan', genre: 'Indie Nusantara', mood: 'Hangat, Legowo', coverUrl: COVER_INDO_INDIE, durationSec: 206, releaseYear: 2019, isIndonesianClassic: true },
  { id: 'trk_indo_rumah_ke_rumah', title: 'Rumah ke Rumah', artist: 'Hindia', artistId: 'artist_hindia', album: 'Menari dengan Bayangan', albumId: 'alb_hindia_bayangan', genre: 'Indie Nusantara', mood: 'Nostalgia', coverUrl: COVER_INDO_INDIE, durationSec: 277, releaseYear: 2019, isIndonesianClassic: true },
  { id: 'trk_indo_membasuh', title: 'Membasuh', artist: 'Hindia feat. Rara Sekar', artistId: 'artist_hindia', album: 'Menari dengan Bayangan', albumId: 'alb_hindia_bayangan', genre: 'Indie Nusantara', mood: 'Syahdu, Damai', coverUrl: COVER_INDO_INDIE, durationSec: 374, releaseYear: 2019, isIndonesianClassic: true },
  { id: 'trk_indo_besok_sampai', title: 'Besok Mungkin Kita Sampai', artist: 'Hindia', artistId: 'artist_hindia', album: 'Menari dengan Bayangan', albumId: 'alb_hindia_bayangan', genre: 'Indie Nusantara', mood: 'Reflektif', coverUrl: COVER_INDO_INDIE, durationSec: 171, releaseYear: 2019, isIndonesianClassic: true },
  { id: 'trk_indo_kita_ke_sana', title: 'Kita ke Sana', artist: 'Hindia', artistId: 'artist_hindia', album: 'Lagipula Hidup Akan Berakhir', albumId: 'alb_hindia_bayangan', genre: 'Indie Nusantara', mood: 'Nostalgia, Penuh Harap', coverUrl: COVER_INDO_INDIE, durationSec: 224, releaseYear: 2023, isIndonesianClassic: true },

  // Nadin Amizah — Selamat Ulang Tahun & Untuk Dunia, Cinta, dan Kotornya
  { id: 'trk_indo_sorai', title: 'Sorai', artist: 'Nadin Amizah', artistId: 'artist_nadin', album: 'Sorai', albumId: 'alb_nadin_ulang_tahun', genre: 'Akustik & Folk', mood: 'Puitis, Ikhlas', coverUrl: COVER_AKUSTIK, durationSec: 278, releaseYear: 2019, isIndonesianClassic: true },
  { id: 'trk_indo_rumpang', title: 'Rumpang', artist: 'Nadin Amizah', artistId: 'artist_nadin', album: 'Selamat Ulang Tahun', albumId: 'alb_nadin_ulang_tahun', genre: 'Akustik & Folk', mood: 'Syahdu', coverUrl: COVER_AKUSTIK, durationSec: 245, releaseYear: 2018, isIndonesianClassic: true },
  { id: 'trk_indo_rayuan_gila', title: 'Rayuan Perempuan Gila', artist: 'Nadin Amizah', artistId: 'artist_nadin', album: 'Untuk Dunia, Cinta, dan Kotornya', albumId: 'alb_nadin_ulang_tahun', genre: 'Akustik & Folk', mood: 'Intim, Emosional', coverUrl: COVER_AKUSTIK, durationSec: 320, releaseYear: 2023, isIndonesianClassic: true },
  { id: 'trk_indo_semua_aku_dirayakan', title: 'Semua Aku Dirayakan', artist: 'Nadin Amizah', artistId: 'artist_nadin', album: 'Untuk Dunia, Cinta, dan Kotornya', albumId: 'alb_nadin_ulang_tahun', genre: 'Akustik & Folk', mood: 'Hangat, Penuh Cinta', coverUrl: COVER_AKUSTIK, durationSec: 311, releaseYear: 2023, isIndonesianClassic: true },
  { id: 'trk_indo_taruh', title: 'Taruh', artist: 'Nadin Amizah', artistId: 'artist_nadin', album: 'Selamat Ulang Tahun', albumId: 'alb_nadin_ulang_tahun', genre: 'Akustik & Folk', mood: 'Lembut, Folk', coverUrl: COVER_AKUSTIK, durationSec: 253, releaseYear: 2020, isIndonesianClassic: true },
  { id: 'trk_indo_berpayung_tuhan', title: 'Berpayung Tuhan', artist: 'Nadin Amizah', artistId: 'artist_nadin', album: 'Untuk Dunia, Cinta, dan Kotornya', albumId: 'alb_nadin_ulang_tahun', genre: 'Akustik & Folk', mood: 'Syahdu', coverUrl: COVER_AKUSTIK, durationSec: 276, releaseYear: 2023, isIndonesianClassic: true },

  // Sheila On 7 — Kisah Klasik Nusantara
  { id: 'trk_indo_sephia', title: 'Sephia', artist: 'Sheila On 7', artistId: 'artist_sheilaon7', album: 'Kisah Klasik Untuk Masa Depan', albumId: 'alb_so7_klasik', genre: 'Pop Rock Klasik', mood: 'Nostalgia', coverUrl: COVER_AKUSTIK, durationSec: 291, releaseYear: 2000, isIndonesianClassic: true },
  { id: 'trk_indo_kisah_klasik', title: 'Sebuah Kisah Klasik', artist: 'Sheila On 7', artistId: 'artist_sheilaon7', album: 'Kisah Klasik Untuk Masa Depan', albumId: 'alb_so7_klasik', genre: 'Pop Rock Klasik', mood: 'Persahabatan', coverUrl: COVER_AKUSTIK, durationSec: 230, releaseYear: 2000, isIndonesianClassic: true },
  { id: 'trk_indo_melompat', title: 'Melompat Lebih Tinggi', artist: 'Sheila On 7', artistId: 'artist_sheilaon7', album: 'Ost. 30 Hari Mencari Cinta', albumId: 'alb_so7_klasik', genre: 'Pop Rock Klasik', mood: 'Bersemangat', coverUrl: COVER_INDO_POP, durationSec: 201, releaseYear: 2003, isIndonesianClassic: true },
  { id: 'trk_indo_anugerah', title: 'Anugerah Terindah Yang Pernah Kumiliki', artist: 'Sheila On 7', artistId: 'artist_sheilaon7', album: 'Sheila On 7', albumId: 'alb_so7_klasik', genre: 'Pop Rock Klasik', mood: 'Romantis, Hangat', coverUrl: COVER_AKUSTIK, durationSec: 263, releaseYear: 1999, isIndonesianClassic: true },
  { id: 'trk_indo_hari_bersamanya', title: 'Hari Bersamanya', artist: 'Sheila On 7', artistId: 'artist_sheilaon7', album: 'Berlayar', albumId: 'alb_so7_klasik', genre: 'Pop Rock Klasik', mood: 'Ceria', coverUrl: COVER_INDO_POP, durationSec: 246, releaseYear: 2011, isIndonesianClassic: true },
  { id: 'trk_indo_seberapa_pantas', title: 'Seberapa Pantas', artist: 'Sheila On 7', artistId: 'artist_sheilaon7', album: '07 Des', albumId: 'alb_so7_klasik', genre: 'Pop Rock Klasik', mood: 'Klasik Nusantara', coverUrl: COVER_AKUSTIK, durationSec: 240, releaseYear: 2002, isIndonesianClassic: true },

  // Dewa 19 — Bintang Lima & Terbaik
  { id: 'trk_indo_kangen', title: 'Kangen', artist: 'Dewa 19', album: 'Dewa 19', albumId: 'alb_dewa19_bintang', genre: 'Pop Rock Klasik', mood: 'Romantis Klasik', coverUrl: COVER_INDO_INDIE, durationSec: 332, releaseYear: 1992, isIndonesianClassic: true },
  { id: 'trk_indo_pupus', title: 'Pupus', artist: 'Dewa 19', album: 'Cintailah Cinta', albumId: 'alb_dewa19_bintang', genre: 'Pop Rock Klasik', mood: 'Melankolis', coverUrl: COVER_INDO_INDIE, durationSec: 304, releaseYear: 2002, isIndonesianClassic: true },
  { id: 'trk_indo_separuh_nafas', title: 'Separuh Nafas', artist: 'Dewa 19', album: 'Bintang Lima', albumId: 'alb_dewa19_bintang', genre: 'Pop Rock Klasik', mood: 'Enerjik, Ikonik', coverUrl: COVER_INDO_INDIE, durationSec: 278, releaseYear: 2000, isIndonesianClassic: true },
  { id: 'trk_indo_roman_picisan', title: 'Roman Picisan', artist: 'Dewa 19', album: 'Bintang Lima', albumId: 'alb_dewa19_bintang', genre: 'Pop Rock Klasik', mood: 'Dramatis, Megah', coverUrl: COVER_INDO_INDIE, durationSec: 240, releaseYear: 2000, isIndonesianClassic: true },
  { id: 'trk_indo_risalah_hati', title: 'Risalah Hati', artist: 'Dewa 19', album: 'Bintang Lima', albumId: 'alb_dewa19_bintang', genre: 'Pop Rock Klasik', mood: 'Rock Balada', coverUrl: COVER_INDO_INDIE, durationSec: 291, releaseYear: 2000, isIndonesianClassic: true },
  { id: 'trk_indo_aku_milikmu', title: 'Aku Milikmu', artist: 'Dewa 19', album: 'Format Masa Depan', albumId: 'alb_dewa19_bintang', genre: 'Pop Rock Klasik', mood: 'Abadi, Hangat', coverUrl: COVER_INDO_INDIE, durationSec: 327, releaseYear: 1994, isIndonesianClassic: true },
  { id: 'trk_indo_dewi', title: 'Dewi', artist: 'Dewa 19', album: 'Kerajaan Cinta', albumId: 'alb_dewa19_bintang', genre: 'Pop Rock Klasik', mood: 'Emosional', coverUrl: COVER_INDO_INDIE, durationSec: 263, releaseYear: 2007, isIndonesianClassic: true },

  // NOAH / Peterpan — Bintang di Surga
  { id: 'trk_indo_yang_terdalam', title: 'Yang Terdalam', artist: 'NOAH', album: 'Taman Langit', albumId: 'alb_noah_bintang_surga', genre: 'Pop Rock Klasik', mood: 'Syahdu, Nostalgia', coverUrl: COVER_INDO_POP, durationSec: 199, releaseYear: 2003, isIndonesianClassic: true },
  { id: 'trk_indo_menghapus_jejakmu', title: 'Menghapus Jejakmu', artist: 'NOAH', album: 'Hari Yang Cerah...', albumId: 'alb_noah_bintang_surga', genre: 'Pop Rock Klasik', mood: 'Cerah, Sing-Along', coverUrl: COVER_INDO_POP, durationSec: 186, releaseYear: 2007, isIndonesianClassic: true },
  { id: 'trk_indo_mungkin_nanti', title: 'Mungkin Nanti', artist: 'Peterpan', album: 'Bintang di Surga', albumId: 'alb_noah_bintang_surga', genre: 'Pop Rock Klasik', mood: 'Nostalgia', coverUrl: COVER_INDO_POP, durationSec: 269, releaseYear: 2004, isIndonesianClassic: true },
  { id: 'trk_indo_kukatakan_indah', title: 'Kukatakan Dengan Indah', artist: 'Peterpan', album: 'Bintang di Surga', albumId: 'alb_noah_bintang_surga', genre: 'Pop Rock Klasik', mood: 'Klasik', coverUrl: COVER_INDO_POP, durationSec: 334, releaseYear: 2004, isIndonesianClassic: true },
  { id: 'trk_indo_ada_apa', title: 'Ada Apa Denganmu', artist: 'Peterpan', album: 'Bintang di Surga', albumId: 'alb_noah_bintang_surga', genre: 'Pop Rock Klasik', mood: 'Enerjik', coverUrl: COVER_INDO_POP, durationSec: 282, releaseYear: 2004, isIndonesianClassic: true },
  { id: 'trk_indo_separuh_aku', title: 'Separuh Aku', artist: 'NOAH', album: 'Seperti Seharusnya', albumId: 'alb_noah_bintang_surga', genre: 'Pop Rock Klasik', mood: 'Emosional', coverUrl: COVER_INDO_POP, durationSec: 268, releaseYear: 2012, isIndonesianClassic: true },
  { id: 'trk_indo_bintang_surga', title: 'Bintang di Surga', artist: 'NOAH', album: 'Bintang di Surga', albumId: 'alb_noah_bintang_surga', genre: 'Pop Rock Klasik', mood: 'Epik', coverUrl: COVER_INDO_POP, durationSec: 300, releaseYear: 2004, isIndonesianClassic: true },

  // Pamungkas — Flying Solo & Walk the Talk
  { id: 'trk_indo_kenangan_manis', title: 'Kenangan Manis', artist: 'Pamungkas', artistId: 'artist_pamungkas', album: 'Walk the Talk', albumId: 'alb_pamungkas_solo', genre: 'R&B & City Pop', mood: 'Nostalgia, Hangat', coverUrl: COVER_CITY_RNB, durationSec: 207, releaseYear: 2018, isIndonesianClassic: true },
  { id: 'trk_indo_one_only', title: 'One Only', artist: 'Pamungkas', artistId: 'artist_pamungkas', album: 'Walk the Talk', albumId: 'alb_pamungkas_solo', genre: 'R&B & City Pop', mood: 'Romantis', coverUrl: COVER_CITY_RNB, durationSec: 254, releaseYear: 2018, isIndonesianClassic: true },
  { id: 'trk_indo_letting_go', title: "I Love You But I'm Letting Go", artist: 'Pamungkas', artistId: 'artist_pamungkas', album: 'Walk the Talk', albumId: 'alb_pamungkas_solo', genre: 'R&B & City Pop', mood: 'Syahdu', coverUrl: COVER_CITY_RNB, durationSec: 221, releaseYear: 2018, isIndonesianClassic: true },
  { id: 'trk_indo_monolog', title: 'Monolog', artist: 'Pamungkas', artistId: 'artist_pamungkas', album: 'Walk the Talk', albumId: 'alb_pamungkas_solo', genre: 'Akustik & Folk', mood: 'Tenang, Intim', coverUrl: COVER_CITY_RNB, durationSec: 207, releaseYear: 2018, isIndonesianClassic: true },
  { id: 'trk_indo_closure', title: 'Closure', artist: 'Pamungkas', artistId: 'artist_pamungkas', album: 'Solipsism 0.2', albumId: 'alb_pamungkas_solo', genre: 'R&B & City Pop', mood: 'Malam, Groove', coverUrl: COVER_CITY_RNB, durationSec: 263, releaseYear: 2021, isIndonesianClassic: true },

  // Mahakarya Pop & Jazz Nusantara (Glenn Fredly, Raisa, Maliq, Payung Teduh, Yura Yunita, Kahitna)
  { id: 'trk_indo_januari', title: 'Januari', artist: 'Glenn Fredly', album: 'Selamat Pagi, Dunia!', albumId: 'alb_legend_indo_pop', genre: 'Pop Indonesia', mood: 'Legendaris, Pilu', coverUrl: COVER_AKUSTIK, durationSec: 225, releaseYear: 2002, isIndonesianClassic: true },
  { id: 'trk_indo_akhir_cerita', title: 'Akhir Cerita Cinta', artist: 'Glenn Fredly', album: 'Selamat Pagi, Dunia!', albumId: 'alb_legend_indo_pop', genre: 'Pop Indonesia', mood: 'Syahdu', coverUrl: COVER_AKUSTIK, durationSec: 255, releaseYear: 2002, isIndonesianClassic: true },
  { id: 'trk_indo_kali_kedua', title: 'Kali Kedua', artist: 'Raisa', album: 'Handmade', albumId: 'alb_legend_indo_pop', genre: 'Pop Indonesia', mood: 'Romantis, Elegan', coverUrl: COVER_INDO_POP, durationSec: 256, releaseYear: 2016, isIndonesianClassic: true },
  { id: 'trk_indo_pilihanku', title: 'Pilihanku', artist: "MALIQ & D'Essentials", album: 'The Beginning of a Beautiful Life', albumId: 'alb_legend_indo_pop', genre: 'R&B & City Pop', mood: 'Jazz Pop, Ceria', coverUrl: COVER_CITY_RNB, durationSec: 234, releaseYear: 2009, isIndonesianClassic: true },
  { id: 'trk_indo_akad', title: 'Akad', artist: 'Payung Teduh', album: 'Ruang Tunggu', albumId: 'alb_legend_indo_pop', genre: 'Akustik & Folk', mood: 'Hangat, Romantis', coverUrl: COVER_AKUSTIK, durationSec: 260, releaseYear: 2017, isIndonesianClassic: true },
  { id: 'trk_indo_untuk_perempuan', title: 'Untuk Perempuan Yang Sedang Di Pelukan', artist: 'Payung Teduh', album: 'Dunia Batas', albumId: 'alb_legend_indo_pop', genre: 'Akustik & Folk', mood: 'Keroncong Jazz', coverUrl: COVER_AKUSTIK, durationSec: 342, releaseYear: 2012, isIndonesianClassic: true },
  { id: 'trk_indo_tutur_batin', title: 'Tutur Batin', artist: 'Yura Yunita', album: 'Tutur Batin', albumId: 'alb_legend_indo_pop', genre: 'Pop Indonesia', mood: 'Menguatkan', coverUrl: COVER_INDO_POP, durationSec: 218, releaseYear: 2021, isIndonesianClassic: true },
  { id: 'trk_indo_cantik', title: 'Cantik', artist: 'Kahitna', album: 'Cantik', albumId: 'alb_legend_indo_pop', genre: 'Pop Indonesia', mood: 'Romantis Klasik', coverUrl: COVER_INDO_POP, durationSec: 238, releaseYear: 1996, isIndonesianClassic: true },
];

export const TRACKS: Track[] = [
  ...CORE_TRACKS,
  ...EXTRA_VIRAL_SEEDS.map(makeCatalogTrack),
  ...EXTRA_INDO_SEEDS.map(makeCatalogTrack),
];

const ALL_VIRAL_IDS = TRACKS.filter((t) => t.isViral).map((t) => t.id);
const GLOBAL_CHILL_VIRAL_IDS = TRACKS.filter((t) => t.albumId === 'alb_viral_global_chill').map((t) => t.id);

export const ALBUMS: Album[] = [
  {
    id: 'alb_lagu_viral_id',
    title: 'Lagu Viral Top 50+',
    artist: 'Kurasi Lagu Terpopuler',
    artistId: 'artist_bernadya',
    category: 'viral',
    description: 'Kumpulan lebih dari 50 lagu paling viral saat ini di tangga lagu Indonesia & Global — putar penuh versi original.',
    coverUrl: COVER_VIRAL,
    releaseYear: 2025,
    source: 'musicfy_catalog',
    genre: 'Viral Hits',
    trackIds: ALL_VIRAL_IDS,
  },
  {
    id: 'alb_viral_global_chill',
    title: 'Viral Global & Late Night',
    artist: 'Pilihan Lagu Trending',
    artistId: 'artist_pamungkas',
    category: 'viral',
    description: 'Trek viral global pilihan bernuansa hangat untuk menemani malam dan berkendara.',
    coverUrl: COVER_CITY_RNB,
    releaseYear: 2025,
    source: 'musicfy_catalog',
    genre: 'Pop & R&B',
    trackIds: GLOBAL_CHILL_VIRAL_IDS,
  },
  {
    id: 'alb_tulus_manusia',
    title: 'Manusia & Monokrom',
    artist: 'Tulus',
    artistId: 'artist_tulus',
    category: 'indonesian_famous',
    description: 'Antologi album populer Tulus tentang fase kehidupan manusia dengan aransemen orkestra memukau.',
    coverUrl: COVER_INDO_POP,
    releaseYear: 2022,
    source: 'musicfy_catalog',
    genre: 'Pop Indonesia',
    trackIds: TRACKS.filter((t) => t.albumId === 'alb_tulus_manusia').map((t) => t.id),
  },
  {
    id: 'alb_hindia_bayangan',
    title: 'Menari & Hidup Akan Berakhir',
    artist: 'Hindia',
    artistId: 'artist_hindia',
    category: 'indonesian_famous',
    description: 'Karya ikonik Hindia yang memadukan lirik jujur generasi urban dengan musik indie modern.',
    coverUrl: COVER_INDO_INDIE,
    releaseYear: 2023,
    source: 'musicfy_catalog',
    genre: 'Indie Nusantara',
    trackIds: TRACKS.filter((t) => t.albumId === 'alb_hindia_bayangan').map((t) => t.id),
  },
  {
    id: 'alb_nadin_ulang_tahun',
    title: 'Selamat Ulang Tahun',
    artist: 'Nadin Amizah',
    artistId: 'artist_nadin',
    category: 'indonesian_famous',
    description: 'Album folk intim berbalut lirik puitis tentang keluarga, tumbuh dewasa, dan penerimaan.',
    coverUrl: COVER_AKUSTIK,
    releaseYear: 2020,
    source: 'musicfy_catalog',
    genre: 'Akustik & Folk',
    trackIds: TRACKS.filter((t) => t.albumId === 'alb_nadin_ulang_tahun').map((t) => t.id),
  },
  {
    id: 'alb_so7_klasik',
    title: 'Kisah Klasik Nusantara',
    artist: 'Sheila On 7',
    artistId: 'artist_sheilaon7',
    category: 'indonesian_famous',
    description: 'Antologi lagu abadi band legendaris Yogyakarta yang selalu hidup di hati pendengar.',
    coverUrl: COVER_AKUSTIK,
    releaseYear: 1999,
    source: 'musicfy_catalog',
    genre: 'Pop Rock Klasik',
    trackIds: TRACKS.filter((t) => t.albumId === 'alb_so7_klasik').map((t) => t.id),
  },
  {
    id: 'alb_dewa19_bintang',
    title: 'Bintang Lima & Terbaik',
    artist: 'Dewa 19',
    artistId: 'artist_sheilaon7',
    category: 'indonesian_famous',
    description: 'Deretan lagu mahakarya rock & balada Dewa 19 yang melintasi generasi.',
    coverUrl: COVER_INDO_INDIE,
    releaseYear: 2000,
    source: 'musicfy_catalog',
    genre: 'Pop Rock Klasik',
    trackIds: TRACKS.filter((t) => t.albumId === 'alb_dewa19_bintang').map((t) => t.id),
  },
  {
    id: 'alb_noah_bintang_surga',
    title: 'Bintang di Surga',
    artist: 'NOAH & Peterpan',
    artistId: 'artist_sheilaon7',
    category: 'indonesian_famous',
    description: 'Album terlaris sepanjang masa yang menjadi soundtrack kenangan musik Indonesia.',
    coverUrl: COVER_INDO_POP,
    releaseYear: 2004,
    source: 'musicfy_catalog',
    genre: 'Pop Rock Klasik',
    trackIds: TRACKS.filter((t) => t.albumId === 'alb_noah_bintang_surga').map((t) => t.id),
  },
  {
    id: 'alb_pamungkas_solo',
    title: 'Flying Solo & Walk the Talk',
    artist: 'Pamungkas',
    artistId: 'artist_pamungkas',
    category: 'indonesian_famous',
    description: 'Eksplorasi R&B dan soul modern musisi independen Indonesia untuk suasana malam.',
    coverUrl: COVER_CITY_RNB,
    releaseYear: 2019,
    source: 'musicfy_catalog',
    genre: 'R&B & City Pop',
    trackIds: TRACKS.filter((t) => t.albumId === 'alb_pamungkas_solo').map((t) => t.id),
  },
  {
    id: 'alb_legend_indo_pop',
    title: 'Mahakarya Pop & Jazz Nusantara',
    artist: 'Glenn Fredly, Raisa, Payung Teduh & Lainnya',
    artistId: 'artist_tulus',
    category: 'indonesian_famous',
    description: 'Kurasi lagu emas pop, jazz, dan folk dari para maestro musik Indonesia.',
    coverUrl: COVER_AKUSTIK,
    releaseYear: 2017,
    source: 'musicfy_catalog',
    genre: 'Pop Indonesia',
    trackIds: TRACKS.filter((t) => t.albumId === 'alb_legend_indo_pop').map((t) => t.id),
  },
];

export const ARTIST_RELEASES: ArtistReleaseNotification[] = [
  {
    id: 'rel_bernadya_2025',
    artistId: 'artist_bernadya',
    artistName: 'Bernadya',
    releaseTitle: 'Satu Bulan (Acoustic Lossless Master)',
    releaseType: 'Single Baru',
    releasedAtLabel: 'Baru rilis · 2 jam lalu',
    source: 'musicfy_catalog',
    trackId: 'trk_viral_satu_bulan',
    coverUrl: COVER_VIRAL,
  },
  {
    id: 'rel_tulus_2025',
    artistId: 'artist_tulus',
    artistName: 'Tulus',
    releaseTitle: 'Manusia: Live Studio Session Jakarta',
    releaseType: 'Live Session',
    releasedAtLabel: 'Baru rilis · Kemarin',
    source: 'musicfy_catalog',
    trackId: 'trk_indo_hati_hati',
    coverUrl: COVER_INDO_POP,
  },
  {
    id: 'rel_hindia_2025',
    artistId: 'artist_hindia',
    artistName: 'Hindia',
    releaseTitle: 'Cincin & Evaluasi (24-bit Remaster)',
    releaseType: 'Album Deluxe',
    releasedAtLabel: 'Baru rilis · 2 hari lalu',
    source: 'musicfy_catalog',
    trackId: 'trk_indo_cincin',
    coverUrl: COVER_INDO_INDIE,
  },
  {
    id: 'rel_salpriadi_2025',
    artistId: 'artist_salpriadi',
    artistName: 'Sal Priadi',
    releaseTitle: 'Gala Bunga Matahari (Orkestra Edition)',
    releaseType: 'Single Baru',
    releasedAtLabel: 'Baru rilis · 3 hari lalu',
    source: 'musicfy_catalog',
    trackId: 'trk_viral_gala_bunga',
    coverUrl: COVER_VIRAL,
  },
  {
    id: 'rel_nadin_2025',
    artistId: 'artist_nadin',
    artistName: 'Nadin Amizah',
    releaseTitle: 'Bertaut (Tape Session)',
    releaseType: 'Live Session',
    releasedAtLabel: 'Baru rilis · 4 hari lalu',
    source: 'musicfy_catalog',
    trackId: 'trk_indo_bertaut',
    coverUrl: COVER_AKUSTIK,
  },
  {
    id: 'rel_juicy_2025',
    artistId: 'artist_juicyluicy',
    artistName: 'Juicy Luicy',
    releaseTitle: 'Sialan (Late Night Mix)',
    releaseType: 'Single Baru',
    releasedAtLabel: 'Baru rilis · 5 hari lalu',
    source: 'musicfy_catalog',
    trackId: 'trk_viral_sialan',
    coverUrl: COVER_CITY_RNB,
  },
  {
    id: 'rel_so7_2025',
    artistId: 'artist_sheilaon7',
    artistName: 'Sheila On 7',
    releaseTitle: 'Dan... (25th Anniversary Master)',
    releaseType: 'Album Deluxe',
    releasedAtLabel: 'Baru rilis · Minggu ini',
    source: 'musicfy_catalog',
    trackId: 'trk_indo_dan',
    coverUrl: COVER_AKUSTIK,
  },
  {
    id: 'rel_pamungkas_2025',
    artistId: 'artist_pamungkas',
    artistName: 'Pamungkas',
    releaseTitle: 'To the Bone (Midnight Synth Edit)',
    releaseType: 'Single Baru',
    releasedAtLabel: 'Baru rilis · Minggu ini',
    source: 'musicfy_catalog',
    trackId: 'trk_indo_to_the_bone',
    coverUrl: COVER_CITY_RNB,
  },
];

export function parseLrcLyrics(lrc: string): LyricLine[] {
  const rawEntries: Array<{ timeSec: number; text: string }> = [];
  for (const raw of lrc.split('\n')) {
    const match = raw.match(/^\[(\d+):(\d+(?:\.\d+)?)\]\s*(.*)$/);
    if (match) {
      const mins = Number(match[1]);
      const secs = Number(match[2]);
      rawEntries.push({
        timeSec: Number((mins * 60 + secs).toFixed(2)),
        text: match[3].trim(),
      });
    }
  }
  const lines: LyricLine[] = [];
  for (let i = 0; i < rawEntries.length; i++) {
    const entry = rawEntries[i];
    if (!entry.text) continue;
    const nextEntry = rawEntries[i + 1];
    lines.push({
      timeSec: entry.timeSec,
      endTimeSec: nextEntry ? Math.max(entry.timeSec + 0.5, nextEntry.timeSec) : undefined,
      text: entry.text,
    });
  }
  return lines;
}

export function formatLyricsToLrc(lyrics: LyricLine[]): string {
  return lyrics
    .map((l) => {
      const mins = Math.floor(l.timeSec / 60)
        .toString()
        .padStart(2, '0');
      const secs = Math.floor(l.timeSec % 60)
        .toString()
        .padStart(2, '0');
      return `[${mins}:${secs}] ${l.text}`;
    })
    .join('\n');
}
