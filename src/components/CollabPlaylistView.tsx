import React, { useState } from 'react';
import { Users, Plus, Share2, Play, Pause, Trash2, Check, UserPlus, Link2, Music2, Lock, Film } from 'lucide-react';
import { CollaborativePlaylist, PlaylistMember, PlaylistTrackItem, Track } from '../types';
import { COVER_VIRAL } from '../data/catalog';
import { formatTimeSec } from '../utils/offlineStorage';

interface CollabPlaylistViewProps {
  userId: string | null;
  playlists: CollaborativePlaylist[];
  activePlaylistId: string | null;
  activeMembers: PlaylistMember[];
  activeTracks: PlaylistTrackItem[];
  catalog: Track[];
  currentTrackId?: string | null;
  isPlaying?: boolean;
  onSelectPlaylist: (id: string) => void;
  onCreatePlaylist: (title: string, description: string, isCollaborative?: boolean) => Promise<void>;
  onTogglePlaylistCollaborative: (playlistId: string, isCollaborative: boolean) => Promise<void>;
  onJoinByCode: (codeOrId: string) => Promise<void>;
  onAddTrackToPlaylist: (playlistId: string, track: Track) => Promise<void>;
  onRemoveTrackFromPlaylist: (playlistId: string, itemId: string) => Promise<void>;
  onDeletePlaylist: (playlistId: string) => Promise<void>;
  onPlayPlaylistTracks: (items: PlaylistTrackItem[], startIndex?: number) => void;
  onTogglePlay?: () => void;
  onOpenVideoClip?: (items: PlaylistTrackItem[], itemIndex: number) => void;
  onRequireSignIn: () => void;
}

export const CollabPlaylistView: React.FC<CollabPlaylistViewProps> = React.memo(({
  userId,
  playlists,
  activePlaylistId,
  activeMembers,
  activeTracks,
  catalog,
  currentTrackId = null,
  isPlaying = false,
  onSelectPlaylist,
  onCreatePlaylist,
  onTogglePlaylistCollaborative,
  onJoinByCode,
  onAddTrackToPlaylist,
  onRemoveTrackFromPlaylist,
  onDeletePlaylist,
  onPlayPlaylistTracks,
  onTogglePlay,
  onOpenVideoClip,
  onRequireSignIn,
}) => {
  const [newTitle, setNewTitle] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newIsCollaborative, setNewIsCollaborative] = useState(false);
  const [joinCode, setJoinCode] = useState('');
  const [selectedAddTrackId, setSelectedAddTrackId] = useState(catalog[0]?.id ?? '');
  const [creating, setCreating] = useState(false);
  const [joining, setJoining] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const activePlaylist = playlists.find((p) => p.id === activePlaylistId) ?? null;

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!userId) {
      onRequireSignIn();
      return;
    }
    if (!newTitle.trim()) return;
    setCreating(true);
    setError(null);
    try {
      await onCreatePlaylist(newTitle.trim(), newDesc.trim(), newIsCollaborative);
      setNewTitle('');
      setNewDesc('');
      setFeedback(
        newIsCollaborative
          ? 'Daftar putar kolaboratif berhasil dibuat & siap dibagikan.'
          : 'Daftar putar pribadi berhasil dibuat dan tidak dapat dilihat akun lain.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal membuat daftar putar.');
    } finally {
      setCreating(false);
    }
  }

  async function handleToggleCollaborative(playlist: CollaborativePlaylist, nextCollaborative: boolean) {
    if (!userId) {
      onRequireSignIn();
      return;
    }
    if (playlist.ownerId !== userId || playlist.isCollaborative === nextCollaborative) return;
    setTogglingId(playlist.id);
    setError(null);
    try {
      await onTogglePlaylistCollaborative(playlist.id, nextCollaborative);
      setFeedback(
        nextCollaborative
          ? `"${playlist.title}" kini dibuka untuk kolaborasi. Bagikan kode ${playlist.shareCode} ke teman.`
          : `"${playlist.title}" diubah ke mode Pribadi. Akun lain tidak dapat melihatnya lagi.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memperbarui pengaturan kolaborasi.');
    } finally {
      setTogglingId(null);
    }
  }

  async function handleJoin(e: React.FormEvent) {
    e.preventDefault();
    if (!userId) {
      onRequireSignIn();
      return;
    }
    if (!joinCode.trim()) return;
    setJoining(true);
    setError(null);
    try {
      await onJoinByCode(joinCode.trim());
      setJoinCode('');
      setFeedback('Berhasil bergabung ke daftar putar kolaboratif secara real-time.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Kode atau tautan daftar putar tidak ditemukan.');
    } finally {
      setJoining(false);
    }
  }

  function copyShareLink(playlist: CollaborativePlaylist) {
    if (!playlist.isCollaborative) return;
    const shareUrl = `${window.location.origin}/?playlist=${playlist.id}`;
    navigator.clipboard?.writeText(shareUrl);
    setCopiedId(playlist.id);
    setTimeout(() => setCopiedId(null), 2000);
  }

  if (!userId) {
    return (
      <div className="border border-neutral-200 dark:border-neutral-800 rounded-2xl p-8 md:p-12 text-center bg-neutral-50/60 dark:bg-[#15171E] max-w-2xl mx-auto my-6">
        <Users className="w-9 h-9 mx-auto text-[#FF5A00] mb-3" />
        <h1 className="font-display text-2xl font-bold text-neutral-900 dark:text-white">
          Daftar Putar Pribadi & Kolaborasi
        </h1>
        <p className="text-sm text-neutral-600 dark:text-neutral-400 mt-2 max-w-md mx-auto leading-relaxed">
          Masuk dengan akun Google untuk membuat daftar lagu pribadi khusus akun Anda atau mengatur daftar putar menjadi kolaboratif bersama teman.
        </p>
        <button
          type="button"
          onClick={onRequireSignIn}
          className="mt-6 inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-[#FF5A00] hover:bg-[#E04F00] text-white text-sm font-semibold transition-colors cursor-pointer"
        >
          Masuk dengan Google
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div className="max-w-3xl">
        <h1 className="font-display text-2xl md:text-3xl font-bold text-neutral-900 dark:text-white tracking-tight">
          Daftar Putar Pribadi & Kolaborasi
        </h1>
        <p className="mt-2 text-sm md:text-base text-neutral-600 dark:text-neutral-400">
          Atur daftar putar Anda sebagai <span className="font-semibold text-neutral-800 dark:text-neutral-200">Pribadi</span> agar tidak terlihat akun lain, atau aktifkan <span className="font-semibold text-neutral-800 dark:text-neutral-200">Kolaborasi</span> untuk berbagi dan menyusun lagu bersama teman.
        </p>
      </div>

      {error && (
        <div className="p-4 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 text-sm text-red-700 dark:text-red-300">
          {error}
        </div>
      )}
      {feedback && (
        <div className="p-4 rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/30 text-sm text-emerald-700 dark:text-emerald-300">
          {feedback}
        </div>
      )}

      {/* Create & Join Forms */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <form
          onSubmit={handleCreate}
          className="border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 bg-neutral-50/60 dark:bg-[#15171E] space-y-3"
        >
          <h2 className="font-display text-sm font-bold text-neutral-900 dark:text-white">
            Buat Daftar Putar Baru
          </h2>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setNewIsCollaborative(false)}
              className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                !newIsCollaborative
                  ? 'border-[#FF5A00] bg-[#FF5A00]/10 text-[#FF5A00]'
                  : 'border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#0D0E12] text-neutral-600 dark:text-neutral-300'
              }`}
            >
              <Lock className="w-3.5 h-3.5" />
              <span>Pribadi (Terkunci)</span>
            </button>
            <button
              type="button"
              onClick={() => setNewIsCollaborative(true)}
              className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                newIsCollaborative
                  ? 'border-[#FF5A00] bg-[#FF5A00]/10 text-[#FF5A00]'
                  : 'border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#0D0E12] text-neutral-600 dark:text-neutral-300'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>Kolaborasikan</span>
            </button>
          </div>
          <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
            {newIsCollaborative
              ? 'Daftar putar dapat dilihat, diikuti, dan diisi bersama akun lain melalui kode undangan.'
              : 'Daftar putar bersifat pribadi — disembunyikan dan tidak dapat dilihat akun lainnya.'}
          </p>
          <input
            type="text"
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            maxLength={80}
            placeholder="Nama daftar putar (mis. Musik Santai)"
            className="w-full px-3.5 py-2.5 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#0D0E12] text-sm text-neutral-900 dark:text-white focus:outline-none focus:border-[#FF5A00]"
          />
          <input
            type="text"
            value={newDesc}
            onChange={(e) => setNewDesc(e.target.value)}
            maxLength={200}
            placeholder="Deskripsi singkat (opsional)"
            className="w-full px-3.5 py-2.5 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#0D0E12] text-sm text-neutral-900 dark:text-white focus:outline-none focus:border-[#FF5A00]"
          />
          <button
            type="submit"
            disabled={creating || !newTitle.trim()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#FF5A00] hover:bg-[#E04F00] disabled:opacity-50 text-white text-xs font-semibold transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>
              {creating
                ? 'Membuat...'
                : newIsCollaborative
                ? 'Buat Playlist Kolaborasi'
                : 'Buat Playlist Pribadi'}
            </span>
          </button>
        </form>

        <form
          onSubmit={handleJoin}
          className="border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 bg-neutral-50/60 dark:bg-[#15171E] space-y-3 flex flex-col justify-between"
        >
          <div className="space-y-3">
            <h2 className="font-display text-sm font-bold text-neutral-900 dark:text-white">
              Gabung Daftar Putar Teman
            </h2>
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              Masukkan kode undangan (contoh: MFY-84K2) dari teman. Hanya daftar putar berstatus Kolaborasi yang dapat diakses.
            </p>
            <input
              type="text"
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value)}
              placeholder="Masukkan kode undangan..."
              className="w-full px-3.5 py-2.5 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#0D0E12] text-sm font-mono-tabular text-neutral-900 dark:text-white focus:outline-none focus:border-[#FF5A00]"
            />
          </div>
          <div>
            <button
              type="submit"
              disabled={joining || !joinCode.trim()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#FF5A00] hover:bg-[#E04F00] disabled:opacity-50 text-white text-xs font-semibold transition-colors cursor-pointer"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>{joining ? 'Bergabung...' : 'Gabung Sekarang'}</span>
            </button>
          </div>
        </form>
      </div>

      {/* Main Split: Playlist List + Active Real-Time Playlist Detail */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left List */}
        <div className="lg:col-span-4 space-y-2.5">
          <h3 className="font-display text-sm font-bold text-neutral-900 dark:text-white px-1">
            Daftar Putar Anda & Kolaborasi ({playlists.length})
          </h3>
          {playlists.length === 0 ? (
            <div className="border border-neutral-200 dark:border-neutral-800 rounded-xl p-5 text-xs text-neutral-500 dark:text-neutral-400">
              Belum ada daftar putar. Buat baru di formulir kiri atas.
            </div>
          ) : (
            playlists.map((pl) => {
              const selected = pl.id === activePlaylist?.id;
              const isOwner = pl.ownerId === userId;
              const isBusy = togglingId === pl.id;
              return (
                <div
                  key={pl.id}
                  className={`rounded-xl border transition-colors overflow-hidden ${
                    selected
                      ? 'border-[#FF5A00] bg-[#FF5A00]/8 dark:bg-[#FF5A00]/12'
                      : 'border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#15171E] hover:border-neutral-300 dark:hover:border-neutral-700'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onSelectPlaylist(pl.id)}
                    className="w-full text-left p-3.5 cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-display text-sm font-bold text-neutral-900 dark:text-white truncate">
                        {pl.title}
                      </span>
                      {pl.isCollaborative ? (
                        <span className="font-mono-tabular text-[11px] font-semibold text-[#FF5A00] shrink-0">
                          {pl.shareCode}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-neutral-600 dark:text-neutral-300 shrink-0">
                          <Lock className="w-3 h-3 text-neutral-500" />
                          <span>Pribadi</span>
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1 truncate">
                      {pl.isCollaborative
                        ? `Kolaborasi · ${pl.ownerName}`
                        : 'Terkunci · Tidak terlihat akun lain'}
                    </p>
                  </button>

                  {isOwner && (
                    <div className="px-3.5 py-2 border-t border-neutral-200/70 dark:border-neutral-800/80 bg-white/70 dark:bg-[#0D0E12]/60 flex items-center justify-between gap-2">
                      <span className="text-[11px] font-medium text-neutral-600 dark:text-neutral-400">
                        {pl.isCollaborative ? 'Bisa dilihat akun lain' : 'Hanya untuk akun Anda'}
                      </span>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={pl.isCollaborative}
                        disabled={isBusy}
                        onClick={() => handleToggleCollaborative(pl, !pl.isCollaborative)}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer disabled:opacity-50 ${
                          pl.isCollaborative
                            ? 'border-[#FF5A00]/40 bg-[#FF5A00]/10 text-[#FF5A00] hover:bg-[#FF5A00]/15'
                            : 'border-neutral-300 dark:border-neutral-700 bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-200 hover:border-[#FF5A00]'
                        }`}
                      >
                        {pl.isCollaborative ? (
                          <>
                            <Users className="w-3 h-3" />
                            <span>{isBusy ? 'Menyimpan...' : 'Kolaborasi Aktif'}</span>
                          </>
                        ) : (
                          <>
                            <Lock className="w-3 h-3" />
                            <span>{isBusy ? 'Menyimpan...' : 'Pribadi'}</span>
                          </>
                        )}
                      </button>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Right Detail */}
        <div className="lg:col-span-8">
          {!activePlaylist ? (
            <div className="border border-neutral-200 dark:border-neutral-800 rounded-2xl p-10 text-center bg-neutral-50/50 dark:bg-[#15171E]">
              <Music2 className="w-8 h-8 mx-auto text-neutral-400 mb-2" />
              <p className="text-sm font-medium text-neutral-700 dark:text-neutral-300">
                Pilih daftar putar di sebelah kiri untuk mengatur privasi, melihat daftar lagu, atau berkolaborasi
              </p>
            </div>
          ) : (
            <div className="border border-neutral-200 dark:border-neutral-800 rounded-2xl p-6 bg-white dark:bg-[#15171E] space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-5 border-b border-neutral-200 dark:border-neutral-800">
                <div>
                  <div className="flex items-center gap-2 text-xs text-neutral-500 dark:text-neutral-400">
                    <span className="inline-flex items-center gap-1">
                      {activePlaylist.isCollaborative ? (
                        <Users className="w-3.5 h-3.5 text-[#FF5A00]" />
                      ) : (
                        <Lock className="w-3.5 h-3.5 text-neutral-500" />
                      )}
                      {activePlaylist.isCollaborative ? 'Daftar Putar Kolaboratif' : 'Daftar Putar Pribadi'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-tabular font-semibold text-[#FF5A00]">
                      {activePlaylist.isCollaborative ? `Kode: ${activePlaylist.shareCode}` : 'Terkunci'}
                    </span>
                  </div>
                  <h2 className="font-display text-xl font-bold text-neutral-900 dark:text-white mt-1">
                    {activePlaylist.title}
                  </h2>
                  {activePlaylist.description && (
                    <p className="text-xs text-neutral-600 dark:text-neutral-400 mt-1">
                      {activePlaylist.description}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={activeTracks.length === 0}
                    onClick={() => onPlayPlaylistTracks(activeTracks, 0)}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#FF5A00] hover:bg-[#E04F00] disabled:opacity-40 text-white text-xs sm:text-sm font-semibold shadow-sm shadow-[#FF5A00]/25 transition-colors cursor-pointer"
                  >
                    <Play className="w-4 h-4 fill-current" />
                    <span>Putar Semua</span>
                  </button>
                  {activePlaylist.isCollaborative && (
                    <button
                      type="button"
                      onClick={() => copyShareLink(activePlaylist)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-neutral-200 dark:border-neutral-700 hover:border-[#FF5A00] text-xs font-semibold text-neutral-700 dark:text-neutral-200 transition-colors cursor-pointer"
                    >
                      {copiedId === activePlaylist.id ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                          <span>Tautan Disalin</span>
                        </>
                      ) : (
                        <>
                          <Share2 className="w-3.5 h-3.5" />
                          <span>Bagikan Tautan</span>
                        </>
                      )}
                    </button>
                  )}
                  {activePlaylist.ownerId === userId && (
                    <button
                      type="button"
                      onClick={() => onDeletePlaylist(activePlaylist.id)}
                      aria-label="Hapus daftar putar"
                      className="p-2 rounded-lg border border-neutral-200 dark:border-neutral-700 text-neutral-500 hover:border-red-500 hover:text-red-500 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {/* Owner Privacy & Collaboration Control */}
              {activePlaylist.ownerId === userId && (
                <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50/70 dark:bg-[#0D0E12] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-bold text-neutral-900 dark:text-white">
                      Pengaturan Kolaborasi & Privasi
                    </p>
                    <p className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-0.5">
                      {activePlaylist.isCollaborative
                        ? 'Aktif — Akun lain yang memiliki kode dapat melihat & menambahkan lagu.'
                        : 'Nonaktif (Pribadi) — Daftar putar ini tersembunyi dan tidak dapat dilihat akun lain.'}
                    </p>
                  </div>
                  <div className="inline-flex rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#15171E] p-1 shrink-0">
                    <button
                      type="button"
                      disabled={togglingId === activePlaylist.id}
                      onClick={() => handleToggleCollaborative(activePlaylist, false)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                        !activePlaylist.isCollaborative
                          ? 'bg-[#FF5A00] text-white'
                          : 'text-neutral-600 dark:text-neutral-300 hover:text-neutral-900 dark:hover:text-white'
                      }`}
                    >
                      <Lock className="w-3.5 h-3.5" />
                      <span>Pribadi</span>
                    </button>
                    <button
                      type="button"
                      disabled={togglingId === activePlaylist.id}
                      onClick={() => handleToggleCollaborative(activePlaylist, true)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                        activePlaylist.isCollaborative
                          ? 'bg-[#FF5A00] text-white'
                          : 'text-neutral-600 dark:text-neutral-300 hover:text-neutral-900 dark:hover:text-white'
                      }`}
                    >
                      <Users className="w-3.5 h-3.5" />
                      <span>Kolaborasikan</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Active Collaborators or Private Notice */}
              {activePlaylist.isCollaborative ? (
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <h3 className="text-xs font-semibold text-neutral-500 dark:text-neutral-400">
                      Kolaborator Aktif ({activeMembers.length})
                    </h3>
                    <span className="inline-flex items-center gap-1 text-[11px] text-neutral-500 dark:text-neutral-400">
                      <Link2 className="w-3 h-3" />
                      Sinkron Real-Time
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {activeMembers.map((m) => (
                      <div
                        key={m.uid}
                        className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-[#0D0E12] text-xs"
                      >
                        {m.photoURL ? (
                          <img
                            src={m.photoURL}
                            alt={m.displayName}
                            loading="lazy"
                            decoding="async"
                            referrerPolicy="no-referrer"
                            className="w-5 h-5 rounded-full object-cover"
                          />
                        ) : (
                          <span className="w-5 h-5 rounded-full bg-[#FF5A00]/15 text-[#FF5A00] flex items-center justify-center font-bold text-[10px]">
                            {m.displayName.charAt(0).toUpperCase()}
                          </span>
                        )}
                        <span className="font-medium text-neutral-800 dark:text-neutral-200">{m.displayName}</span>
                        <span className="text-[11px] text-neutral-400">
                          · {m.role === 'owner' ? 'Pembuat' : 'Editor'}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50/60 dark:bg-[#0D0E12] text-xs text-neutral-600 dark:text-neutral-300">
                  <Lock className="w-4 h-4 text-[#FF5A00] shrink-0" />
                  <span>
                    Mode Pribadi aktif — hanya akun Google Anda yang dapat melihat, memutar, dan mengubah isi daftar putar ini.
                  </span>
                </div>
              )}

              {/* Quick Add Track Bar */}
              <div className="flex flex-col sm:flex-row gap-2.5">
                <select
                  value={selectedAddTrackId}
                  onChange={(e) => setSelectedAddTrackId(e.target.value)}
                  className="flex-1 px-3 py-2 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-[#0D0E12] text-xs text-neutral-900 dark:text-white focus:outline-none focus:border-[#FF5A00]"
                >
                  {catalog.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.title} — {t.artist}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={async () => {
                    const track = catalog.find((c) => c.id === selectedAddTrackId);
                    if (track) {
                      await onAddTrackToPlaylist(activePlaylist.id, track);
                    }
                  }}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-[#FF5A00] hover:bg-[#E04F00] text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Tambah Lagu</span>
                </button>
              </div>

              {/* Real-time Tracks List */}
              <div className="space-y-2">
                {activeTracks.length > 0 && (
                  <div className="flex items-center justify-between px-2 pb-1 text-xs text-neutral-500 dark:text-neutral-400">
                    <span className="font-semibold text-neutral-700 dark:text-neutral-200">
                      Daftar Lagu ({activeTracks.length})
                    </span>
                    <span>Ketuk lagu atau tombol ▶ untuk memutar</span>
                  </div>
                )}

                {activeTracks.length === 0 ? (
                  <p className="py-8 text-center text-xs text-neutral-500 dark:text-neutral-400">
                    Daftar putar ini masih kosong. Tambahkan lagu dari dropdown di atas atau dari Beranda.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {activeTracks.map((item, idx) => {
                      const isCurrent =
                        currentTrackId !== null &&
                        (item.trackId === currentTrackId ||
                          item.trackId === currentTrackId.replace(/[^a-zA-Z0-9_-]/g, '_'));
                      const rowPlaying = isCurrent && isPlaying;

                      const handleRowPlay = () => {
                        if (isCurrent && onTogglePlay) {
                          onTogglePlay();
                        } else {
                          onPlayPlaylistTracks(activeTracks, idx);
                        }
                      };

                      return (
                        <div
                          key={item.id}
                          onClick={handleRowPlay}
                          role="button"
                          tabIndex={0}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              handleRowPlay();
                            }
                          }}
                          aria-label={`${rowPlaying ? 'Jeda' : 'Putar'} ${item.title}`}
                          className={`p-2.5 sm:px-3 sm:py-2.5 rounded-xl border flex items-center justify-between gap-3 transition-all cursor-pointer group ${
                            isCurrent
                              ? 'border-[#FF5A00]/40 bg-[#FF5A00]/8 dark:bg-[#FF5A00]/12'
                              : 'border-transparent hover:border-neutral-200 dark:hover:border-neutral-800 hover:bg-neutral-50 dark:hover:bg-[#191C26]'
                          }`}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <span
                              className={`font-mono-tabular text-xs w-5 text-right shrink-0 ${
                                isCurrent ? 'text-[#FF5A00] font-bold' : 'text-neutral-400'
                              }`}
                            >
                              {idx + 1}
                            </span>

                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleRowPlay();
                              }}
                              aria-label={`${rowPlaying ? 'Jeda' : 'Putar'} ${item.title}`}
                              className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 transition-all cursor-pointer shadow-sm ${
                                rowPlaying
                                  ? 'bg-[#FF5A00] text-white shadow-[#FF5A00]/30 scale-105'
                                  : 'bg-[#FF5A00] hover:bg-[#E04F00] text-white shadow-[#FF5A00]/20 group-hover:scale-105'
                              }`}
                            >
                              {rowPlaying ? (
                                <Pause className="w-4 h-4 fill-current" />
                              ) : (
                                <Play className="w-4 h-4 fill-current ml-0.5" />
                              )}
                            </button>

                            <img
                              src={item.coverUrl || COVER_VIRAL}
                              alt={item.title}
                              loading="lazy"
                              decoding="async"
                              referrerPolicy="no-referrer"
                              className="w-11 h-11 rounded-xl object-cover border border-neutral-200/80 dark:border-neutral-700/80 shrink-0"
                            />

                            <div className="min-w-0">
                              <p
                                className={`text-sm font-bold truncate transition-colors ${
                                  isCurrent
                                    ? 'text-[#FF5A00]'
                                    : 'text-neutral-900 dark:text-white group-hover:text-[#FF5A00]'
                                }`}
                              >
                                {item.title}
                              </p>
                              <p className="text-xs text-neutral-500 dark:text-neutral-400 truncate mt-0.5">
                                {item.artist} · Ditambah oleh {item.addedByName}
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                            <span className="font-mono-tabular text-xs text-neutral-400 hidden sm:inline mr-1">
                              {formatTimeSec(item.durationSec)}
                            </span>
                            {onOpenVideoClip && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onOpenVideoClip(activeTracks, idx);
                                }}
                                title="Tampilkan Video Clip"
                                aria-label="Tampilkan Video Clip"
                                className="p-2 rounded-xl border border-neutral-200 dark:border-neutral-700 text-neutral-600 dark:text-neutral-300 hover:border-[#FF5A00] hover:text-[#FF5A00] transition-colors cursor-pointer"
                              >
                                <Film className="w-4 h-4" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onRemoveTrackFromPlaylist(activePlaylist.id, item.id);
                              }}
                              title="Hapus lagu dari daftar putar"
                              aria-label="Hapus lagu dari daftar putar"
                              className="p-2 rounded-xl text-neutral-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
});

