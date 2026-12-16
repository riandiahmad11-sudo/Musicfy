export type MusicSource = 'musicfy_ai' | 'musicfy_catalog';

export type PlaybackDeliveryMode = 'on_demand' | 'ott_radio';

export type AudioQuality = 'lossless' | 'high' | 'standard';

export type RepeatMode = 'off' | 'playlist' | 'one';

export interface LyricLine {
  timeSec: number;
  endTimeSec?: number;
  text: string;
}

export interface Track {
  id: string;
  title: string;
  artist: string;
  artistId: string;
  album: string;
  albumId: string;
  genre: string;
  mood: string;
  source: MusicSource;
  sourceUrl: string;
  streamUrl?: string;
  mediaRef?: string;
  coverUrl: string;
  durationSec: number;
  bpm: number;
  musicalKey: string;
  chords: string[];
  melodyMidi?: number[];
  lyrics: LyricLine[];
  isViral?: boolean;
  isIndonesianClassic?: boolean;
  releaseYear: number;
}

export interface Album {
  id: string;
  title: string;
  artist: string;
  artistId: string;
  category: 'viral' | 'indonesian_famous';
  description: string;
  coverUrl: string;
  releaseYear: number;
  source: MusicSource;
  genre: string;
  trackIds: string[];
}

export interface Artist {
  id: string;
  name: string;
  origin: string;
  genre: string;
  avatarUrl: string;
  monthlyListeners: string;
}

export interface ArtistReleaseNotification {
  id: string;
  artistId: string;
  artistName: string;
  releaseTitle: string;
  releaseType: 'Single Baru' | 'Album Deluxe' | 'Live Session';
  releasedAtLabel: string;
  source: MusicSource;
  trackId: string;
  coverUrl: string;
}

export interface CollaborativePlaylist {
  id: string;
  title: string;
  description: string;
  ownerId: string;
  ownerName: string;
  shareCode: string;
  isCollaborative: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PlaylistMember {
  uid: string;
  displayName: string;
  photoURL?: string;
  role: 'owner' | 'editor';
  joinedAt?: unknown;
}

export interface PlaylistTrackItem {
  id: string;
  trackId: string;
  title: string;
  artist: string;
  album?: string;
  source: MusicSource;
  coverUrl?: string;
  streamUrl?: string;
  durationSec: number;
  bpm?: number;
  musicalKey?: string;
  addedByUid: string;
  addedByName: string;
  addedAt?: unknown;
}

export interface AiComposedTrack {
  id: string;
  ownerId: string;
  title: string;
  artist: string;
  genre: string;
  mood: string;
  bpm: number;
  musicalKey: string;
  durationSec: number;
  chords: string[];
  melodyMidi?: number[];
  arrangementNote?: string;
  lyricsLrc: string;
  createdAt?: unknown;
}

export interface UserProfile {
  uid: string;
  displayName: string;
  email?: string;
  photoURL?: string;
  favoriteGenres: string[];
  followedArtistIds: string[];
  readReleaseIds: string[];
  preferredQuality: AudioQuality;
  theme: 'light' | 'dark';
  preferredMood?: string;
  preferredVibeSource?: string;
  onboardingCompleted?: boolean;
}

export interface UserLikedTrack {
  id: string;
  trackId: string;
  title: string;
  artist: string;
  album?: string;
  genre?: string;
  coverUrl?: string;
  durationSec: number;
  source: MusicSource;
  likedAt?: unknown;
}

export interface UserHistoryItem {
  id: string;
  trackId: string;
  title: string;
  artist: string;
  album?: string;
  genre?: string;
  coverUrl?: string;
  durationSec: number;
  playCount: number;
  lastPlayedAt?: unknown;
}

export interface PodcastShow {
  id: string;
  podcastRef: string;
  feedRef?: string;
  title: string;
  publisher: string;
  genre: string;
  coverUrl: string;
  episodeCount?: number;
  country?: string;
  description?: string;
  followerCount?: number;
}

export interface PodcastEpisode {
  id: string;
  podcastId: string;
  podcastTitle: string;
  publisher: string;
  title: string;
  description?: string;
  genre: string;
  releaseDate?: string;
  durationSec: number;
  coverUrl: string;
  streamUrl?: string;
  mediaRef?: string;
}

export interface MusicianTrack {
  id: string;
  ownerId: string;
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
  playCount: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}
