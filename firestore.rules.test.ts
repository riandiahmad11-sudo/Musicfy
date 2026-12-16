// Reference test specification for Musicfy Firestore Rules (Dirty Dozen verification)
// Run with Firebase Emulator Suite when testing locally.
export const dirtyDozenPayloads = [
  { name: 'Shadow field on user profile', path: 'users/u1', op: 'create', payload: { uid: 'u1', displayName: 'User', preferredQuality: 'lossless', theme: 'light', isAdmin: true } },
  { name: 'Unverified email write', path: 'users/u1', op: 'create', auth: { uid: 'u1', token: { email_verified: false } } },
  { name: 'Cross-user PII read', path: 'users/u2', op: 'get', auth: { uid: 'u1' } },
  { name: 'Owner spoofing on playlist', path: 'playlists/p1', op: 'create', payload: { ownerId: 'u2', title: 'Hack' }, auth: { uid: 'u1' } },
  { name: 'Immutable ownerId mutation', path: 'playlists/p1', op: 'update', payload: { ownerId: 'u2' }, auth: { uid: 'u1' } },
  { name: 'Role escalation on member join', path: 'playlists/p1/members/u2', op: 'create', payload: { uid: 'u2', role: 'owner' }, auth: { uid: 'u2' } },
  { name: 'Non-member track injection', path: 'playlists/p1/tracks/t1', op: 'create', auth: { uid: 'stranger' } },
  { name: 'Orphaned track write', path: 'playlists/missing/tracks/t1', op: 'create', auth: { uid: 'u1' } },
  { name: 'Path variable poisoning', path: 'playlists/bad$$id', op: 'create', auth: { uid: 'u1' } },
  { name: 'Client timestamp forgery', path: 'aiTracks/a1', op: 'create', payload: { createdAt: '2020-01-01T00:00:00Z' }, auth: { uid: 'u1' } },
  { name: 'Unbounded favoriteGenres list', path: 'users/u1', op: 'update', payload: { favoriteGenres: Array(25).fill('Pop') }, auth: { uid: 'u1' } },
  { name: 'Blanket playlist list query', path: 'playlists', op: 'list', auth: { uid: 'u1' } },
  { name: 'Non-admin global schedule overwrite', path: 'settings/scheduled_recommendations', op: 'update', payload: { recs: [] }, auth: { uid: 'u1', token: { email: 'random@gmail.com', email_verified: true } } },
  { name: 'Podcast follower counter inflation without atomic follow', path: 'podcastFollowStats/pod_123', op: 'update', payload: { followerCount: 9999 }, auth: { uid: 'u1', token: { email_verified: true } } },
  { name: 'MusicianTrack owner spoofing on upload', path: 'musicianTracks/m1', op: 'create', payload: { ownerId: 'victim', title: 'Track', playCount: 0 }, auth: { uid: 'attacker', token: { email_verified: true } } },
  { name: 'Unpublished musician draft read by stranger', path: 'musicianTracks/m_draft', op: 'get', auth: { uid: 'stranger' } },
  { name: 'Non-owner editing musician track metadata', path: 'musicianTracks/m1', op: 'update', payload: { title: 'Hacked' }, auth: { uid: 'stranger', token: { email_verified: true } } },
];
