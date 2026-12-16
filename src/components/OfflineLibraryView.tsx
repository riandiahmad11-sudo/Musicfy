import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  Download,
  Film,
  FolderHeart,
  FolderPlus,
  HardDriveDownload,
  ListMusic,
  Loader2,
  Pencil,
  Play,
  Plus,
  Search,
  Shuffle,
  Trash2,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { Track } from '../types';
import {
  OfflinePlaylistGroup,
  OfflineTrackRecord,
  deleteOfflineGroup,
  formatBytes,
  formatTimeSec,
  getAllOfflineGroups,
  saveOfflineGroup,
} from '../utils/offlineStorage';

interface OfflineLibraryViewProps {
  ownerUid?: string;
  offlineTracks: OfflineTrackRecord[];
  offlineMode: boolean;
  catalogTracks?: Track[];
  savingOfflineId?: string | null;
  onToggleOfflineMode: () => void;
  onPlayTrack: (track: Track, queue?: Track[]) => void;
  onRemoveOffline: (trackId: string) => Promise<void>;
  onEnsureTrackOffline?: (track: Track) => Promise<boolean>;
  onOpenVideoClip?: (track: Track, queue?: Track[]) => void;
  onNotify?: (message: string) => void;
}

const GROUP_QUICK_PRESETS = [
  'Perjalanan',
  'Olahraga',
  'Fokus Kerja',
  'Santai Malam',
  'Karaoke Offline',
];

function shuffleTracks(list: Track[]): Track[] {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

const GroupArtworkMosaic: React.FC<{
  covers: string[];
  altLabel: string;
  sizeClass?: string;
}> = ({ covers, altLabel, sizeClass = 'w-14 h-14' }) => {
  const uniqueCovers = covers.filter(Boolean).slice(0, 4);

  if (uniqueCovers.length === 0) {
    return (
      <div
        className={`${sizeClass} rounded-xl bg-neutral-100 dark:bg-[#1E222D] border border-neutral-200 dark:border-neutral-700/70 flex items-center justify-center shrink-0`}
      >
        <ListMusic className="w-6 h-6 text-[#FF5A00]" />
      </div>
    );
  }

  if (uniqueCovers.length < 4) {
    return (
      <img
        src={uniqueCovers[0]}
        alt={altLabel}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        className={`${sizeClass} rounded-xl object-cover shrink-0 bg-neutral-200 dark:bg-neutral-800`}
      />
    );
  }

  return (
    <div
      className={`${sizeClass} rounded-xl overflow-hidden grid grid-cols-2 grid-rows-2 gap-0.5 bg-neutral-200 dark:bg-neutral-800 shrink-0`}
    >
      {uniqueCovers.map((src, idx) => (
        <img
          key={`${src}-${idx}`}
          src={src}
          alt={`${altLabel} ${idx + 1}`}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover"
        />
      ))}
    </div>
  );
};

export const OfflineLibraryView: React.FC<OfflineLibraryViewProps> = React.memo(({
  ownerUid = 'guest',
  offlineTracks,
  offlineMode,
  catalogTracks = [],
  savingOfflineId = null,
  onToggleOfflineMode,
  onPlayTrack,
  onRemoveOffline,
  onEnsureTrackOffline,
  onOpenVideoClip,
  onNotify,
}) => {
  const [groups, setGroups] = useState<OfflinePlaylistGroup[]>([]);
  const [groupsLoading, setGroupsLoading] = useState(true);
  const [activeGroupId, setActiveGroupId] = useState<string>('all');
  const [filterQuery, setFilterQuery] = useState('');

  // Create group state
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newGroupName, setNewGroupName] = useState('');
  const [newGroupDesc, setNewGroupDesc] = useState('');
  const [newGroupSelectedIds, setNewGroupSelectedIds] = useState<string[]>([]);
  const [savingGroup, setSavingGroup] = useState(false);

  // Edit / rename / delete group state
  const [editingGroupId, setEditingGroupId] = useState<string | null>(null);
  const [editingGroupName, setEditingGroupName] = useState('');
  const [editingGroupDesc, setEditingGroupDesc] = useState('');
  const [confirmDeleteGroupId, setConfirmDeleteGroupId] = useState<string | null>(null);

  // Track -> Group assignment popover
  const [assignPopoverTrackId, setAssignPopoverTrackId] = useState<string | null>(null);
  const [quickNewGroupName, setQuickNewGroupName] = useState('');

  // Add tracks modal (when viewing a group)
  const [showAddTracksModal, setShowAddTracksModal] = useState(false);
  const [addModalTab, setAddModalTab] = useState<'offline' | 'catalog'>('offline');
  const [addModalQuery, setAddModalQuery] = useState('');

  const loadGroups = useCallback(async () => {
    setGroupsLoading(true);
    try {
      const loaded = await getAllOfflineGroups(ownerUid || 'guest');
      setGroups(loaded);
    } catch {
      setGroups([]);
    } finally {
      setGroupsLoading(false);
    }
  }, [ownerUid]);

  useEffect(() => {
    void loadGroups();
    setActiveGroupId('all');
    setConfirmDeleteGroupId(null);
    setEditingGroupId(null);
    setAssignPopoverTrackId(null);
  }, [loadGroups]);

  const offlineTrackMap = useMemo(() => {
    const map = new Map<string, OfflineTrackRecord>();
    for (const rec of offlineTracks) {
      map.set(rec.track.id, rec);
    }
    return map;
  }, [offlineTracks]);

  const totalBytes = useMemo(
    () => offlineTracks.reduce((acc, rec) => acc + rec.sizeBytes, 0),
    [offlineTracks]
  );

  // Resolve active records & playable queue
  const activeGroup = useMemo(
    () => (activeGroupId === 'all' ? null : groups.find((g) => g.id === activeGroupId) || null),
    [activeGroupId, groups]
  );

  useEffect(() => {
    if (activeGroupId !== 'all' && !groupsLoading && !groups.some((g) => g.id === activeGroupId)) {
      setActiveGroupId('all');
    }
  }, [activeGroupId, groups, groupsLoading]);

  const getGroupRecords = useCallback(
    (group: OfflinePlaylistGroup): OfflineTrackRecord[] => {
      const seen = new Set<string>();
      const list: OfflineTrackRecord[] = [];
      for (const tid of group.trackIds) {
        if (seen.has(tid)) continue;
        const rec = offlineTrackMap.get(tid);
        if (rec) {
          seen.add(tid);
          list.push(rec);
        }
      }
      return list;
    },
    [offlineTrackMap]
  );

  const displayedRecords = useMemo(() => {
    const base = activeGroup ? getGroupRecords(activeGroup) : offlineTracks;
    const q = filterQuery.trim().toLowerCase();
    if (!q) return base;
    return base.filter(
      (rec) =>
        rec.track.title.toLowerCase().includes(q) ||
        rec.track.artist.toLowerCase().includes(q) ||
        rec.track.album.toLowerCase().includes(q)
    );
  }, [activeGroup, filterQuery, getGroupRecords, offlineTracks]);

  const activePlayableQueue = useMemo(
    () => displayedRecords.map((r) => r.track),
    [displayedRecords]
  );

  const trackGroupNamesMap = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const g of groups) {
      for (const tid of g.trackIds) {
        const prev = map.get(tid) || [];
        if (!prev.includes(g.name)) {
          map.set(tid, [...prev, g.name]);
        }
      }
    }
    return map;
  }, [groups]);

  // Handlers for Group CRUD
  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = newGroupName.trim();
    if (!cleanName) return;
    setSavingGroup(true);
    try {
      const now = Date.now();
      const created: OfflinePlaylistGroup = {
        id: `grp_${now}_${Math.random().toString(36).slice(2, 7)}`,
        ownerUid: ownerUid || 'guest',
        name: cleanName.slice(0, 60),
        description: newGroupDesc.trim().slice(0, 140) || undefined,
        trackIds: Array.from(new Set(newGroupSelectedIds)),
        createdAt: now,
        updatedAt: now,
      };
      await saveOfflineGroup(created);
      setGroups((prev) => [created, ...prev]);
      setActiveGroupId(created.id);
      setNewGroupName('');
      setNewGroupDesc('');
      setNewGroupSelectedIds([]);
      setShowCreateModal(false);
      onNotify?.(`Group playlist "${created.name}" berhasil dibuat.`);
    } finally {
      setSavingGroup(false);
    }
  };

  const handleSaveRenameGroup = async (group: OfflinePlaylistGroup) => {
    const cleanName = editingGroupName.trim();
    if (!cleanName) return;
    const updated: OfflinePlaylistGroup = {
      ...group,
      name: cleanName.slice(0, 60),
      description: editingGroupDesc.trim().slice(0, 140) || undefined,
      updatedAt: Date.now(),
    };
    await saveOfflineGroup(updated);
    setGroups((prev) => prev.map((g) => (g.id === updated.id ? updated : g)));
    setEditingGroupId(null);
    onNotify?.(`Nama group diperbarui menjadi "${updated.name}".`);
  };

  const handleDeleteGroup = async (group: OfflinePlaylistGroup) => {
    await deleteOfflineGroup(group.id);
    setGroups((prev) => prev.filter((g) => g.id !== group.id));
    if (activeGroupId === group.id) {
      setActiveGroupId('all');
    }
    setConfirmDeleteGroupId(null);
    onNotify?.(`Group "${group.name}" dihapus (lagu offline tetap tersimpan).`);
  };

  const handleToggleTrackInGroup = async (group: OfflinePlaylistGroup, trackId: string) => {
    const exists = group.trackIds.includes(trackId);
    const nextTrackIds = exists
      ? group.trackIds.filter((id) => id !== trackId)
      : [...group.trackIds, trackId];
    const updated: OfflinePlaylistGroup = {
      ...group,
      trackIds: nextTrackIds,
      updatedAt: Date.now(),
    };
    await saveOfflineGroup(updated);
    setGroups((prev) => prev.map((g) => (g.id === updated.id ? updated : g)));
  };

  const handleQuickCreateAndAssign = async (trackId: string) => {
    const cleanName = quickNewGroupName.trim();
    if (!cleanName) return;
    const now = Date.now();
    const created: OfflinePlaylistGroup = {
      id: `grp_${now}_${Math.random().toString(36).slice(2, 7)}`,
      ownerUid: ownerUid || 'guest',
      name: cleanName.slice(0, 60),
      trackIds: [trackId],
      createdAt: now,
      updatedAt: now,
    };
    await saveOfflineGroup(created);
    setGroups((prev) => [created, ...prev]);
    setQuickNewGroupName('');
    onNotify?.(`Lagu ditambahkan ke group baru "${created.name}".`);
  };

  const handleDownloadAndAddToActiveGroup = async (track: Track) => {
    if (!activeGroup) return;
    let isOfflineNow = offlineTrackMap.has(track.id);
    if (!isOfflineNow && onEnsureTrackOffline) {
      isOfflineNow = await onEnsureTrackOffline(track);
    }
    if (isOfflineNow && !activeGroup.trackIds.includes(track.id)) {
      await handleToggleTrackInGroup(activeGroup, track.id);
      onNotify?.(`"${track.title}" tersimpan offline & masuk ke group "${activeGroup.name}".`);
    }
  };

  const handleRemoveOfflineWithPrune = async (trackId: string) => {
    await onRemoveOffline(trackId);
    const affected = groups.filter((g) => g.trackIds.includes(trackId));
    if (affected.length > 0) {
      const updatedList = await Promise.all(
        affected.map(async (g) => {
          const next = {
            ...g,
            trackIds: g.trackIds.filter((id) => id !== trackId),
            updatedAt: Date.now(),
          };
          await saveOfflineGroup(next);
          return next;
        })
      );
      setGroups((prev) =>
        prev.map((g) => updatedList.find((u) => u.id === g.id) || g)
      );
    }
  };

  const filteredCatalogForModal = useMemo(() => {
    const q = addModalQuery.trim().toLowerCase();
    const source = catalogTracks;
    const matches = q
      ? source.filter(
          (t) =>
            t.title.toLowerCase().includes(q) ||
            t.artist.toLowerCase().includes(q) ||
            t.album.toLowerCase().includes(q)
        )
      : source;
    return matches.slice(0, 30);
  }, [addModalQuery, catalogTracks]);

  const filteredOfflineForModal = useMemo(() => {
    const q = addModalQuery.trim().toLowerCase();
    if (!q) return offlineTracks;
    return offlineTracks.filter(
      (r) =>
        r.track.title.toLowerCase().includes(q) ||
        r.track.artist.toLowerCase().includes(q) ||
        r.track.album.toLowerCase().includes(q)
    );
  }, [addModalQuery, offlineTracks]);

  const activeGroupStats = useMemo(() => {
    if (!activeGroup) {
      const totalSec = offlineTracks.reduce((acc, r) => acc + (r.track.durationSec || 0), 0);
      return { count: offlineTracks.length, bytes: totalBytes, durationSec: totalSec };
    }
    const recs = getGroupRecords(activeGroup);
    return {
      count: recs.length,
      bytes: recs.reduce((acc, r) => acc + r.sizeBytes, 0),
      durationSec: recs.reduce((acc, r) => acc + (r.track.durationSec || 0), 0),
    };
  }, [activeGroup, getGroupRecords, offlineTracks, totalBytes]);

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl md:text-3xl font-bold text-neutral-900 dark:text-white tracking-tight">
            Mode Offline & Group Playlist
          </h1>
          <p className="mt-1.5 text-sm text-neutral-600 dark:text-neutral-400">
            Kelola lagu tersimpan di perangkat dan susun ke dalam group playlist agar tetap rapi diputar tanpa koneksi internet.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => setShowCreateModal(true)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#FF5A00] hover:bg-[#E04F00] text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Buat Group Playlist</span>
          </button>

          <button
            type="button"
            onClick={onToggleOfflineMode}
            className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              offlineMode
                ? 'bg-neutral-900 dark:bg-white text-white dark:text-neutral-900'
                : 'border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#15171E] text-neutral-800 dark:text-neutral-200 hover:border-[#FF5A00]'
            }`}
          >
            {offlineMode ? <WifiOff className="w-4 h-4 text-[#FF5A00]" /> : <Wifi className="w-4 h-4" />}
            <span>{offlineMode ? 'Mode Offline Aktif' : 'Aktifkan Mode Offline'}</span>
          </button>
        </div>
      </div>

      {/* Storage & Group Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="border border-neutral-200 dark:border-neutral-800 rounded-xl p-4 bg-neutral-50/70 dark:bg-[#15171E]">
          <p className="text-xs text-neutral-500 dark:text-neutral-400">Total Lagu Tersimpan</p>
          <p className="font-mono-tabular text-2xl font-bold text-neutral-900 dark:text-white mt-1">
            {offlineTracks.length}
          </p>
        </div>
        <div className="border border-neutral-200 dark:border-neutral-800 rounded-xl p-4 bg-neutral-50/70 dark:bg-[#15171E]">
          <p className="text-xs text-neutral-500 dark:text-neutral-400">Group Playlist Offline</p>
          <p className="font-mono-tabular text-2xl font-bold text-neutral-900 dark:text-white mt-1">
            {groups.length}
          </p>
        </div>
        <div className="border border-neutral-200 dark:border-neutral-800 rounded-xl p-4 bg-neutral-50/70 dark:bg-[#15171E]">
          <p className="text-xs text-neutral-500 dark:text-neutral-400">Kapasitas Audio Lokal</p>
          <div className="flex items-baseline justify-between gap-2 mt-1">
            <p className="font-mono-tabular text-2xl font-bold text-neutral-900 dark:text-white">
              {formatBytes(totalBytes)}
            </p>
            <span className="text-xs font-medium text-[#FF5A00]">
              {offlineMode ? 'Pemutar Lokal' : 'Streaming + Lokal'}
            </span>
          </div>
        </div>
      </div>

      {/* Group Selector Shelf */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-display text-base font-bold text-neutral-900 dark:text-white">
            Daftar Group Playlist
          </h2>
          {groups.length > 0 && (
            <button
              type="button"
              onClick={() => setShowCreateModal(true)}
              className="text-xs font-semibold text-[#FF5A00] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              + Tambah Group
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {/* Default All Offline Card */}
          <div
            onClick={() => {
              setActiveGroupId('all');
              setConfirmDeleteGroupId(null);
              setEditingGroupId(null);
            }}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                setActiveGroupId('all');
              }
            }}
            className={`group rounded-xl p-3.5 border transition-colors cursor-pointer flex items-center justify-between gap-3 ${
              activeGroupId === 'all'
                ? 'border-[#FF5A00] bg-orange-50/60 dark:bg-[#FF5A00]/10'
                : 'border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#15171E] hover:border-neutral-300 dark:hover:border-neutral-700'
            }`}
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-12 h-12 rounded-xl bg-neutral-900 dark:bg-neutral-800 flex items-center justify-center shrink-0">
                <HardDriveDownload className="w-5 h-5 text-[#FF5A00]" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-bold text-neutral-900 dark:text-white truncate">
                  Semua Lagu Offline
                </p>
                <p className="text-xs text-neutral-500 dark:text-neutral-400 truncate mt-0.5 font-mono-tabular">
                  {offlineTracks.length} lagu · {formatBytes(totalBytes)}
                </p>
              </div>
            </div>
            {offlineTracks.length > 0 && (
              <button
                type="button"
                aria-label="Putar semua lagu offline"
                onClick={(e) => {
                  e.stopPropagation();
                  onPlayTrack(
                    offlineTracks[0].track,
                    offlineTracks.map((r) => r.track)
                  );
                }}
                className="w-9 h-9 rounded-full bg-[#FF5A00] hover:bg-[#E04F00] text-white flex items-center justify-center shrink-0 transition-transform active:scale-95 cursor-pointer"
              >
                <Play className="w-4 h-4 fill-current ml-0.5" />
              </button>
            )}
          </div>

          {/* User Offline Group Cards */}
          {groups.map((grp) => {
            const recs = getGroupRecords(grp);
            const grpBytes = recs.reduce((acc, r) => acc + r.sizeBytes, 0);
            const isSelected = activeGroupId === grp.id;
            const covers = recs.map((r) => r.track.coverUrl);

            return (
              <div
                key={grp.id}
                onClick={() => {
                  setActiveGroupId(grp.id);
                  setConfirmDeleteGroupId(null);
                  setEditingGroupId(null);
                }}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setActiveGroupId(grp.id);
                  }
                }}
                className={`group rounded-xl p-3.5 border transition-colors cursor-pointer flex items-center justify-between gap-3 ${
                  isSelected
                    ? 'border-[#FF5A00] bg-orange-50/60 dark:bg-[#FF5A00]/10'
                    : 'border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#15171E] hover:border-neutral-300 dark:hover:border-neutral-700'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <GroupArtworkMosaic covers={covers} altLabel={grp.name} sizeClass="w-12 h-12" />
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-neutral-900 dark:text-white truncate">
                      {grp.name}
                    </p>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400 truncate mt-0.5 font-mono-tabular">
                      {recs.length} lagu · {formatBytes(grpBytes)}
                    </p>
                  </div>
                </div>
                {recs.length > 0 ? (
                  <button
                    type="button"
                    aria-label={`Putar group ${grp.name}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onPlayTrack(
                        recs[0].track,
                        recs.map((r) => r.track)
                      );
                    }}
                    className="w-9 h-9 rounded-full bg-[#FF5A00] hover:bg-[#E04F00] text-white flex items-center justify-center shrink-0 transition-transform active:scale-95 cursor-pointer"
                  >
                    <Play className="w-4 h-4 fill-current ml-0.5" />
                  </button>
                ) : (
                  <button
                    type="button"
                    aria-label={`Isi lagu ke group ${grp.name}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      setActiveGroupId(grp.id);
                      setAddModalTab(offlineTracks.length > 0 ? 'offline' : 'catalog');
                      setShowAddTracksModal(true);
                    }}
                    className="px-2.5 py-1.5 rounded-lg border border-neutral-200 dark:border-neutral-700 text-xs font-semibold text-neutral-600 dark:text-neutral-300 hover:border-[#FF5A00] hover:text-[#FF5A00] shrink-0 cursor-pointer"
                  >
                    + Isi
                  </button>
                )}
              </div>
            );
          })}

          {/* Empty Quick Create Card when no groups exist */}
          {!groupsLoading && groups.length === 0 && (
            <button
              type="button"
              onClick={() => setShowCreateModal(true)}
              className="rounded-xl p-3.5 border border-dashed border-neutral-300 dark:border-neutral-700 hover:border-[#FF5A00] bg-transparent flex items-center gap-3 text-left transition-colors cursor-pointer"
            >
              <div className="w-12 h-12 rounded-xl bg-neutral-100 dark:bg-[#1E222D] flex items-center justify-center shrink-0">
                <FolderHeart className="w-5 h-5 text-[#FF5A00]" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-bold text-neutral-900 dark:text-white truncate">
                  Buat Group Pertama
                </p>
                <p className="text-xs text-neutral-500 dark:text-neutral-400 truncate mt-0.5">
                  Kelompokkan lagu seperti Perjalanan atau Olahraga
                </p>
              </div>
            </button>
          )}
        </div>
      </section>

      {/* Active View Toolbar & Tracklist */}
      <section className="border border-neutral-200 dark:border-neutral-800 rounded-2xl bg-white dark:bg-[#15171E] overflow-visible">
        {/* Active Group / All Offline Header */}
        <div className="p-4 sm:p-5 border-b border-neutral-200 dark:border-neutral-800 space-y-4">
          {activeGroup ? (
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="flex items-start sm:items-center gap-4 min-w-0">
                <GroupArtworkMosaic
                  covers={getGroupRecords(activeGroup).map((r) => r.track.coverUrl)}
                  altLabel={activeGroup.name}
                  sizeClass="w-16 h-16"
                />
                <div className="min-w-0 flex-1">
                  {editingGroupId === activeGroup.id ? (
                    <div className="space-y-2 max-w-md">
                      <input
                        type="text"
                        value={editingGroupName}
                        onChange={(e) => setEditingGroupName(e.target.value)}
                        placeholder="Nama group playlist"
                        maxLength={60}
                        className="w-full px-3 py-1.5 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#0D0F14] text-sm font-bold text-neutral-900 dark:text-white focus:outline-none focus:border-[#FF5A00]"
                      />
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={editingGroupDesc}
                          onChange={(e) => setEditingGroupDesc(e.target.value)}
                          placeholder="Deskripsi singkat (opsional)"
                          maxLength={140}
                          className="flex-1 px-3 py-1.5 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#0D0F14] text-xs text-neutral-800 dark:text-neutral-200 focus:outline-none focus:border-[#FF5A00]"
                        />
                        <button
                          type="button"
                          onClick={() => void handleSaveRenameGroup(activeGroup)}
                          className="px-3 py-1.5 rounded-lg bg-[#FF5A00] text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
                        >
                          Simpan
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingGroupId(null)}
                          className="px-3 py-1.5 rounded-lg border border-neutral-200 dark:border-neutral-700 text-xs font-semibold text-neutral-600 dark:text-neutral-300 cursor-pointer whitespace-nowrap"
                        >
                          Batal
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="flex items-center gap-2">
                        <h3 className="font-display text-lg sm:text-xl font-bold text-neutral-900 dark:text-white truncate">
                          {activeGroup.name}
                        </h3>
                        <button
                          type="button"
                          aria-label="Ubah nama group"
                          onClick={() => {
                            setEditingGroupId(activeGroup.id);
                            setEditingGroupName(activeGroup.name);
                            setEditingGroupDesc(activeGroup.description || '');
                          }}
                          className="p-1.5 rounded-lg text-neutral-400 hover:text-[#FF5A00] transition-colors cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      {activeGroup.description && (
                        <p className="text-xs text-neutral-600 dark:text-neutral-400 mt-0.5 line-clamp-1">
                          {activeGroup.description}
                        </p>
                      )}
                      <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1 font-mono-tabular">
                        Group Playlist · {activeGroupStats.count} lagu ·{' '}
                        {formatTimeSec(activeGroupStats.durationSec)} ·{' '}
                        {formatBytes(activeGroupStats.bytes)}
                      </p>
                    </>
                  )}
                </div>
              </div>

              {/* Group Actions */}
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {activePlayableQueue.length > 0 && (
                  <>
                    <button
                      type="button"
                      onClick={() => onPlayTrack(activePlayableQueue[0], activePlayableQueue)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#FF5A00] hover:bg-[#E04F00] text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Play className="w-3.5 h-3.5 fill-current" />
                      <span>Putar Group</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const shuffled = shuffleTracks(activePlayableQueue);
                        onPlayTrack(shuffled[0], shuffled);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-neutral-200 dark:border-neutral-700 text-neutral-700 dark:text-neutral-200 hover:border-[#FF5A00] hover:text-[#FF5A00] text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Shuffle className="w-3.5 h-3.5" />
                      <span>Acak</span>
                    </button>
                  </>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setAddModalQuery('');
                    setAddModalTab(offlineTracks.length > 0 ? 'offline' : 'catalog');
                    setShowAddTracksModal(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-neutral-200 dark:border-neutral-700 text-neutral-800 dark:text-neutral-200 hover:border-[#FF5A00] hover:text-[#FF5A00] text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Tambah Lagu</span>
                </button>

                {confirmDeleteGroupId === activeGroup.id ? (
                  <div className="inline-flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void handleDeleteGroup(activeGroup)}
                      className="px-3 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold whitespace-nowrap cursor-pointer"
                    >
                      Yakin Hapus Group?
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteGroupId(null)}
                      className="px-2.5 py-2 rounded-lg border border-neutral-200 dark:border-neutral-700 text-xs font-semibold text-neutral-600 dark:text-neutral-300 cursor-pointer"
                    >
                      Batal
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteGroupId(activeGroup.id)}
                    aria-label="Hapus group playlist"
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-neutral-200 dark:border-neutral-700 text-neutral-500 hover:border-red-500 hover:text-red-500 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Hapus Group</span>
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-lg font-bold text-neutral-900 dark:text-white">
                  Semua Lagu Offline
                </h3>
                <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5 font-mono-tabular">
                  {activeGroupStats.count} lagu tersimpan · {formatTimeSec(activeGroupStats.durationSec)} ·{' '}
                  {formatBytes(activeGroupStats.bytes)}
                </p>
              </div>
              {activePlayableQueue.length > 0 && (
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onPlayTrack(activePlayableQueue[0], activePlayableQueue)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#FF5A00] hover:bg-[#E04F00] text-white text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    <span>Putar Semua</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const shuffled = shuffleTracks(activePlayableQueue);
                      onPlayTrack(shuffled[0], shuffled);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-neutral-200 dark:border-neutral-700 text-neutral-700 dark:text-neutral-200 hover:border-[#FF5A00] hover:text-[#FF5A00] text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <Shuffle className="w-3.5 h-3.5" />
                    <span>Acak</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Filter Input inside selected view */}
          {(activeGroup ? getGroupRecords(activeGroup).length > 0 : offlineTracks.length > 0) && (
            <div className="relative max-w-md">
              <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={filterQuery}
                onChange={(e) => setFilterQuery(e.target.value)}
                placeholder="Filter judul lagu, artis, atau album..."
                className="w-full pl-9 pr-8 py-2 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#0D0F14] text-xs text-neutral-900 dark:text-white placeholder:text-neutral-400 focus:outline-none focus:border-[#FF5A00]"
              />
              {filterQuery && (
                <button
                  type="button"
                  onClick={() => setFilterQuery('')}
                  aria-label="Bersihkan pencarian"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-600 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}
        </div>

        {/* Tracklist Body */}
        {displayedRecords.length === 0 ? (
          <div className="p-10 text-center">
            <HardDriveDownload className="w-8 h-8 mx-auto text-neutral-400 mb-2" />
            {activeGroup ? (
              <>
                <h4 className="font-display text-base font-bold text-neutral-900 dark:text-white">
                  {filterQuery ? 'Lagu Tidak Ditemukan di Group Ini' : `Group "${activeGroup.name}" Masih Kosong`}
                </h4>
                <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1 max-w-md mx-auto">
                  {filterQuery
                    ? 'Coba kata kunci lain atau bersihkan filter pencarian.'
                    : 'Tambahkan lagu yang sudah tersimpan offline atau unduh langsung lagu dari katalog ke group ini.'}
                </p>
                {!filterQuery && (
                  <button
                    type="button"
                    onClick={() => {
                      setAddModalQuery('');
                      setAddModalTab(offlineTracks.length > 0 ? 'offline' : 'catalog');
                      setShowAddTracksModal(true);
                    }}
                    className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#FF5A00] hover:bg-[#E04F00] text-white text-xs font-semibold cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Tambah Lagu ke Group</span>
                  </button>
                )}
              </>
            ) : (
              <>
                <h4 className="font-display text-base font-bold text-neutral-900 dark:text-white">
                  {filterQuery ? 'Tidak Ada Lagu yang Cocok' : 'Belum Ada Lagu Offline'}
                </h4>
                <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1 max-w-md mx-auto">
                  {filterQuery
                    ? 'Coba ubah kata kunci pencarian di atas.'
                    : 'Klik tombol simpan offline pada kartu lagu mana saja di Beranda atau pada bilah pemutar di bawah untuk mengunduhnya ke penyimpanan lokal perangkat.'}
                </p>
              </>
            )}
          </div>
        ) : (
          <div className="divide-y divide-neutral-200 dark:divide-neutral-800">
            {displayedRecords.map((rec, index) => {
              const memberGroups = trackGroupNamesMap.get(rec.track.id) || [];
              const isPopoverOpen = assignPopoverTrackId === rec.track.id;

              return (
                <div
                  key={rec.id}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 relative hover:bg-neutral-50/70 dark:hover:bg-white/[0.02] transition-colors"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <span className="font-mono-tabular text-xs text-neutral-400 w-5 text-right shrink-0 hidden sm:inline">
                      {index + 1}
                    </span>
                    <img
                      src={rec.track.coverUrl}
                      alt={rec.track.title}
                      loading="lazy"
                      decoding="async"
                      referrerPolicy="no-referrer"
                      className="w-12 h-12 rounded-lg object-cover shrink-0 bg-neutral-200 dark:bg-neutral-800"
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-neutral-900 dark:text-white truncate">
                        {rec.track.title}
                      </p>
                      <p className="text-xs text-neutral-500 dark:text-neutral-400 truncate mt-0.5">
                        {rec.track.artist} · Kualitas{' '}
                        {rec.quality === 'lossless' ? 'Lossless Master' : rec.quality} ·{' '}
                        <span className="font-mono-tabular">{formatBytes(rec.sizeBytes)}</span>
                        {!activeGroup && memberGroups.length > 0 && (
                          <> · Group: {memberGroups.join(', ')}</>
                        )}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-2 shrink-0">
                    <span className="font-mono-tabular text-xs text-neutral-400 hidden md:inline mr-1">
                      {formatTimeSec(rec.track.durationSec)}
                    </span>

                    {/* Assign to Group Popover Trigger */}
                    <div className="relative">
                      <button
                        type="button"
                        onClick={() =>
                          setAssignPopoverTrackId((prev) =>
                            prev === rec.track.id ? null : rec.track.id
                          )
                        }
                        title="Atur Group Playlist"
                        aria-label="Atur Group Playlist"
                        className={`inline-flex items-center gap-1.5 px-2.5 py-2 rounded-lg border text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                          isPopoverOpen
                            ? 'border-[#FF5A00] text-[#FF5A00] bg-orange-50/70 dark:bg-[#FF5A00]/10'
                            : 'border-neutral-200 dark:border-neutral-700 text-neutral-700 dark:text-neutral-200 hover:border-[#FF5A00] hover:text-[#FF5A00]'
                        }`}
                      >
                        <FolderPlus className="w-3.5 h-3.5" />
                        <span className="hidden lg:inline">Group</span>
                      </button>

                      {isPopoverOpen && (
                        <div className="absolute right-0 bottom-full mb-2 sm:bottom-auto sm:top-full sm:mt-2 z-30 w-64 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#1B1E27] shadow-xl p-3 space-y-2.5">
                          <div className="flex items-center justify-between">
                            <p className="text-xs font-bold text-neutral-900 dark:text-white">
                              Masukkan ke Group
                            </p>
                            <button
                              type="button"
                              onClick={() => setAssignPopoverTrackId(null)}
                              aria-label="Tutup menu group"
                              className="text-neutral-400 hover:text-neutral-600 cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          {groups.length === 0 ? (
                            <p className="text-xs text-neutral-500 dark:text-neutral-400">
                              Belum ada group. Buat langsung di bawah:
                            </p>
                          ) : (
                            <div className="max-h-40 overflow-y-auto space-y-1">
                              {groups.map((grp) => {
                                const checked = grp.trackIds.includes(rec.track.id);
                                return (
                                  <button
                                    key={grp.id}
                                    type="button"
                                    onClick={() => void handleToggleTrackInGroup(grp, rec.track.id)}
                                    className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg hover:bg-neutral-100 dark:hover:bg-white/5 text-left transition-colors cursor-pointer"
                                  >
                                    <span className="text-xs font-medium text-neutral-800 dark:text-neutral-200 truncate">
                                      {grp.name}
                                    </span>
                                    <span
                                      className={`w-4 h-4 rounded flex items-center justify-center border shrink-0 ${
                                        checked
                                          ? 'bg-[#FF5A00] border-[#FF5A00] text-white'
                                          : 'border-neutral-300 dark:border-neutral-600'
                                      }`}
                                    >
                                      {checked && <Check className="w-3 h-3" />}
                                    </span>
                                  </button>
                                );
                              })}
                            </div>
                          )}

                          <div className="pt-2 border-t border-neutral-200 dark:border-neutral-700 flex items-center gap-1.5">
                            <input
                              type="text"
                              value={quickNewGroupName}
                              onChange={(e) => setQuickNewGroupName(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  void handleQuickCreateAndAssign(rec.track.id);
                                }
                              }}
                              placeholder="Nama group baru..."
                              className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-[#0D0F14] text-xs text-neutral-900 dark:text-white focus:outline-none focus:border-[#FF5A00]"
                            />
                            <button
                              type="button"
                              onClick={() => void handleQuickCreateAndAssign(rec.track.id)}
                              disabled={!quickNewGroupName.trim()}
                              className="px-2.5 py-1.5 rounded-lg bg-[#FF5A00] disabled:opacity-40 text-white text-xs font-semibold cursor-pointer shrink-0"
                            >
                              Buat
                            </button>
                          </div>
                        </div>
                      )}
                    </div>

                    {onOpenVideoClip && (
                      <button
                        type="button"
                        onClick={() => onOpenVideoClip(rec.track, activePlayableQueue)}
                        title="Tampilkan Video Clip"
                        aria-label="Tampilkan Video Clip"
                        className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-lg border border-neutral-200 dark:border-neutral-700 text-neutral-700 dark:text-neutral-200 hover:border-[#FF5A00] hover:text-[#FF5A00] text-xs font-semibold transition-colors cursor-pointer"
                      >
                        <Film className="w-3.5 h-3.5" />
                        <span className="hidden lg:inline">Video Clip</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => onPlayTrack(rec.track, activePlayableQueue)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#FF5A00] hover:bg-[#E04F00] text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <Play className="w-3.5 h-3.5 fill-current" />
                      <span>Putar</span>
                    </button>

                    {activeGroup ? (
                      <button
                        type="button"
                        onClick={() => void handleToggleTrackInGroup(activeGroup, rec.track.id)}
                        title={`Keluarkan dari ${activeGroup.name}`}
                        aria-label={`Keluarkan lagu dari ${activeGroup.name}`}
                        className="p-2 rounded-lg border border-neutral-200 dark:border-neutral-700 text-neutral-500 hover:border-amber-500 hover:text-amber-500 transition-colors cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void handleRemoveOfflineWithPrune(rec.track.id)}
                        title="Hapus permanen dari penyimpanan offline"
                        aria-label="Hapus lagu dari offline"
                        className="p-2 rounded-lg border border-neutral-200 dark:border-neutral-700 text-neutral-500 hover:border-red-500 hover:text-red-500 transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Modal: Create Group Playlist */}
      {showCreateModal && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShowCreateModal(false)}
        >
          <div
            className="w-full max-w-lg rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#15171E] p-6 space-y-5 shadow-2xl max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-display text-lg font-bold text-neutral-900 dark:text-white">
                  Buat Group Playlist Offline
                </h2>
                <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                  Tersimpan lokal di perangkat dan bisa diputar kapan saja tanpa internet.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                aria-label="Tutup modal"
                className="p-1.5 rounded-lg text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleCreateGroup(e)} className="space-y-4">
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                  Nama Group
                </label>
                <input
                  type="text"
                  required
                  maxLength={60}
                  value={newGroupName}
                  onChange={(e) => setNewGroupName(e.target.value)}
                  placeholder="Contoh: Musik Perjalanan, Gym Pagi, Akustik Santai..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-[#0D0F14] text-sm text-neutral-900 dark:text-white focus:outline-none focus:border-[#FF5A00]"
                />
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {GROUP_QUICK_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setNewGroupName(preset)}
                      className="px-2.5 py-1 rounded-lg border border-neutral-200 dark:border-neutral-700 text-xs font-medium text-neutral-600 dark:text-neutral-300 hover:border-[#FF5A00] hover:text-[#FF5A00] transition-colors cursor-pointer"
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                  Deskripsi Singkat (Opsional)
                </label>
                <input
                  type="text"
                  maxLength={140}
                  value={newGroupDesc}
                  onChange={(e) => setNewGroupDesc(e.target.value)}
                  placeholder="Kumpulan lagu favorit untuk menemani aktivitas..."
                  className="w-full px-3.5 py-2 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-[#0D0F14] text-xs text-neutral-900 dark:text-white focus:outline-none focus:border-[#FF5A00]"
                />
              </div>

              {offlineTracks.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                      Pilih Lagu Offline Awal ({newGroupSelectedIds.length} dipilih)
                    </label>
                    {newGroupSelectedIds.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setNewGroupSelectedIds([])}
                        className="text-xs font-semibold text-[#FF5A00] hover:underline cursor-pointer"
                      >
                        Reset Pilihan
                      </button>
                    )}
                  </div>
                  <div className="max-h-48 overflow-y-auto border border-neutral-200 dark:border-neutral-800 rounded-xl divide-y divide-neutral-200 dark:divide-neutral-800">
                    {offlineTracks.map((rec) => {
                      const checked = newGroupSelectedIds.includes(rec.track.id);
                      return (
                        <button
                          key={rec.id}
                          type="button"
                          onClick={() =>
                            setNewGroupSelectedIds((prev) =>
                              prev.includes(rec.track.id)
                                ? prev.filter((id) => id !== rec.track.id)
                                : [...prev, rec.track.id]
                            )
                          }
                          className="w-full p-2.5 flex items-center justify-between gap-3 hover:bg-neutral-50 dark:hover:bg-white/[0.03] text-left cursor-pointer"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <img
                              src={rec.track.coverUrl}
                              alt={rec.track.title}
                              referrerPolicy="no-referrer"
                              className="w-9 h-9 rounded-lg object-cover shrink-0"
                            />
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-neutral-900 dark:text-white truncate">
                                {rec.track.title}
                              </p>
                              <p className="text-[11px] text-neutral-500 dark:text-neutral-400 truncate">
                                {rec.track.artist}
                              </p>
                            </div>
                          </div>
                          <span
                            className={`w-4 h-4 rounded flex items-center justify-center border shrink-0 ${
                              checked
                                ? 'bg-[#FF5A00] border-[#FF5A00] text-white'
                                : 'border-neutral-300 dark:border-neutral-600'
                            }`}
                          >
                            {checked && <Check className="w-3 h-3" />}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="px-4 py-2 rounded-xl border border-neutral-200 dark:border-neutral-700 text-xs font-semibold text-neutral-700 dark:text-neutral-200 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={!newGroupName.trim() || savingGroup}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#FF5A00] hover:bg-[#E04F00] disabled:opacity-40 text-white text-xs font-semibold cursor-pointer"
                >
                  {savingGroup && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Simpan Group</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Add Tracks into Selected Group */}
      {showAddTracksModal && activeGroup && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShowAddTracksModal(false)}
        >
          <div
            className="w-full max-w-xl rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#15171E] p-6 space-y-4 shadow-2xl max-h-[88vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h2 className="font-display text-lg font-bold text-neutral-900 dark:text-white truncate">
                  Tambah Lagu ke "{activeGroup.name}"
                </h2>
                <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                  Pilih dari daftar lagu offline atau unduh lagu baru dari katalog.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAddTracksModal(false)}
                aria-label="Tutup modal tambah lagu"
                className="p-1.5 rounded-lg text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200 cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Segmented Control Tabs */}
            <div className="flex items-center gap-1 p-1 rounded-xl bg-neutral-100 dark:bg-[#0D0F14]">
              <button
                type="button"
                onClick={() => setAddModalTab('offline')}
                className={`flex-1 py-2 px-3 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  addModalTab === 'offline'
                    ? 'bg-white dark:bg-[#1E222D] text-neutral-900 dark:text-white shadow-sm'
                    : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-800 dark:hover:text-white'
                }`}
              >
                Lagu Offline ({offlineTracks.length})
              </button>
              <button
                type="button"
                onClick={() => setAddModalTab('catalog')}
                className={`flex-1 py-2 px-3 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  addModalTab === 'catalog'
                    ? 'bg-white dark:bg-[#1E222D] text-neutral-900 dark:text-white shadow-sm'
                    : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-800 dark:hover:text-white'
                }`}
              >
                Unduh dari Katalog ({catalogTracks.length})
              </button>
            </div>

            <div className="relative">
              <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={addModalQuery}
                onChange={(e) => setAddModalQuery(e.target.value)}
                placeholder="Cari judul lagu, penyanyi, atau album..."
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-[#0D0F14] text-xs text-neutral-900 dark:text-white focus:outline-none focus:border-[#FF5A00]"
              />
            </div>

            <div className="flex-1 overflow-y-auto border border-neutral-200 dark:border-neutral-800 rounded-xl divide-y divide-neutral-200 dark:divide-neutral-800 min-h-[220px]">
              {addModalTab === 'offline' ? (
                filteredOfflineForModal.length === 0 ? (
                  <div className="p-8 text-center text-xs text-neutral-500 dark:text-neutral-400">
                    Tidak ada lagu offline yang cocok. Pindah ke tab "Unduh dari Katalog" untuk mengunduh lagu baru.
                  </div>
                ) : (
                  filteredOfflineForModal.map((rec) => {
                    const inGroup = activeGroup.trackIds.includes(rec.track.id);
                    return (
                      <div
                        key={rec.id}
                        className="p-3 flex items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <img
                            src={rec.track.coverUrl}
                            alt={rec.track.title}
                            referrerPolicy="no-referrer"
                            className="w-10 h-10 rounded-lg object-cover shrink-0"
                          />
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-neutral-900 dark:text-white truncate">
                              {rec.track.title}
                            </p>
                            <p className="text-[11px] text-neutral-500 dark:text-neutral-400 truncate">
                              {rec.track.artist} · {formatBytes(rec.sizeBytes)}
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleToggleTrackInGroup(activeGroup, rec.track.id)}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                            inGroup
                              ? 'bg-[#FF5A00] text-white'
                              : 'border border-neutral-200 dark:border-neutral-700 text-neutral-700 dark:text-neutral-200 hover:border-[#FF5A00] hover:text-[#FF5A00]'
                          }`}
                        >
                          {inGroup ? (
                            <>
                              <Check className="w-3.5 h-3.5" />
                              <span>Di Group</span>
                            </>
                          ) : (
                            <>
                              <Plus className="w-3.5 h-3.5" />
                              <span>Masukkan</span>
                            </>
                          )}
                        </button>
                      </div>
                    );
                  })
                )
              ) : filteredCatalogForModal.length === 0 ? (
                <div className="p-8 text-center text-xs text-neutral-500 dark:text-neutral-400">
                  Tidak ada lagu katalog yang cocok dengan pencarian Anda.
                </div>
              ) : (
                filteredCatalogForModal.map((trk) => {
                  const isOffline = offlineTrackMap.has(trk.id);
                  const inGroup = activeGroup.trackIds.includes(trk.id);
                  const isSaving = savingOfflineId === trk.id;

                  return (
                    <div
                      key={trk.id}
                      className="p-3 flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <img
                          src={trk.coverUrl}
                          alt={trk.title}
                          referrerPolicy="no-referrer"
                          className="w-10 h-10 rounded-lg object-cover shrink-0"
                        />
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-neutral-900 dark:text-white truncate">
                            {trk.title}
                          </p>
                          <p className="text-[11px] text-neutral-500 dark:text-neutral-400 truncate">
                            {trk.artist} · {isOffline ? 'Sudah Offline' : 'Perlu Unduh'}
                          </p>
                        </div>
                      </div>

                      {isOffline ? (
                        <button
                          type="button"
                          onClick={() => void handleToggleTrackInGroup(activeGroup, trk.id)}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                            inGroup
                              ? 'bg-[#FF5A00] text-white'
                              : 'border border-neutral-200 dark:border-neutral-700 text-neutral-700 dark:text-neutral-200 hover:border-[#FF5A00] hover:text-[#FF5A00]'
                          }`}
                        >
                          {inGroup ? (
                            <>
                              <Check className="w-3.5 h-3.5" />
                              <span>Di Group</span>
                            </>
                          ) : (
                            <>
                              <Plus className="w-3.5 h-3.5" />
                              <span>Masukkan</span>
                            </>
                          )}
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={isSaving || !onEnsureTrackOffline}
                          onClick={() => void handleDownloadAndAddToActiveGroup(trk)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-neutral-900 dark:bg-white text-white dark:text-neutral-900 hover:opacity-90 disabled:opacity-50 text-xs font-semibold transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          {isSaving ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Download className="w-3.5 h-3.5" />
                          )}
                          <span>{isSaving ? 'Mengunduh...' : 'Unduh & Masukkan'}</span>
                        </button>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setShowAddTracksModal(false)}
                className="px-4 py-2 rounded-xl bg-[#FF5A00] hover:bg-[#E04F00] text-white text-xs font-semibold cursor-pointer"
              >
                Selesai
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
});
