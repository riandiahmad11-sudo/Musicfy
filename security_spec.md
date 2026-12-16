# Musicfy Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Owner-Only PII Isolation (`/users/{userId}`)**: A user profile document containing email and preferences may only be read or written by `request.auth.uid == userId` with verified email. User enumeration (`list`) is completely disabled.
2. **Playlist Master Gate (`/playlists/{playlistId}`)**: Playlist documents validate strict schema keys, shareCode regex, and immutable `ownerId` + `createdAt`. Subcollections (`members` and `tracks`) verify parent playlist existence and membership via `get()` / `exists()`.
3. **Collaborator Role Integrity (`/playlists/{playlistId}/members/{memberUid}`)**: A user may only join as `role: 'editor'` on a playlist where `isCollaborative == true`, or as `role: 'owner'` if they own the parent playlist. No PII (email) is stored in member rosters.
4. **Track Addition Authorization (`/playlists/{playlistId}/tracks/{itemId}`)**: Only verified playlist owners or current members (`isPlaylistMember(playlistId)`) may add or remove tracks, preventing unauthorized vandalism.
5. **AI Track Ownership (`/aiTracks/{trackId}`)**: AI-composed tracks are strictly owned by `ownerId == request.auth.uid` with bounded chord arrays (`<= 32`) and lyrics length (`<= 8000`).
6. **Global Admin Settings Sync (`/settings/{settingId}`)**: Only verified admin emails (`riandiahmad11@gmail.com`, `achmadriandi.eigerindo@gmail.com`) may create or update `scheduled_recommendations` and `home_banner` (with server timestamp and bounded arrays, zero PII), while all users may `get` those two documents to stay synchronized.
7. **Atomic Podcast Follower Counters (`/users/{userId}/followedPodcasts/{podcastId}` & `/podcastFollowStats/{podcastId}`)**: A user can only increment `podcastFollowStats/{podcastId}.followerCount` by `+1` atomically alongside creating their own `users/{uid}/followedPodcasts/{podcastId}` document (`!exists` + `existsAfter`), and can only decrement by `-1` atomically alongside deleting their own follow document (`exists` + `!existsAfter`). No PII is stored in `podcastFollowStats`.
8. **Musician Track Upload Ownership & Draft Isolation (`/musicianTracks/{trackId}`)**: Musicians may create tracks strictly under `ownerId == request.auth.uid` with `playCount == 0` and server timestamps. Unpublished drafts (`isPublished == false`) may only be read (`get`/`list`) by their owner, while published tracks (`isPublished == true`) are publicly readable without PII. Only the track owner may edit metadata or delete their track.

## 2. The "Dirty Dozen" Attack Payloads
1. **Shadow Field Injection on User Profile**: Adding `{ isAdmin: true }` to `/users/{uid}`. Rejected by `keys().hasOnly(...)`.
2. **Email Spoofing (Unverified Email)**: Request with `email_verified: false`. Rejected by `isVerifiedUser()`.
3. **Cross-User Profile Scraping**: User B calling `get` or `list` on `/users/{userA}`. Rejected by `isOwner(userId)` and `isAdminUser()`.
4. **Owner Spoofing on Playlist / MusicianTrack Create**: Creating `/playlists/p1` or `/musicianTracks/m1` with `ownerId: "victimUid"`. Rejected by `incoming().ownerId == request.auth.uid`.
5. **Immutable Field Mutation**: Updating `ownerId` or `createdAt` on `/playlists/p1` or `/musicianTracks/m1`. Rejected by `incoming().ownerId == existing().ownerId && incoming().createdAt == existing().createdAt`.
6. **Privilege Escalation in Playlist Member**: Non-owner joining `/playlists/p1/members/{uid}` with `role: "owner"`. Rejected by parent `ownerId == request.auth.uid` check.
7. **Unauthorized Track Injection**: Non-member trying to add a track to `/playlists/p1/tracks/t1`. Rejected by `isPlaylistMember(playlistId)`.
8. **Orphaned Subcollection Write**: Creating `/playlists/nonexistent/tracks/t1`. Rejected because parent `get()` fails.
9. **Path Variable ID Poisoning**: Creating `/playlists/invalid$$$id` or `/musicianTracks/invalid$$$id` or >128 char ID. Rejected by `isValidId(...)`.
10. **Client Timestamp Forgery**: Setting `createdAt` or `updatedAt` to a past/future timestamp instead of `request.time`. Rejected by `incoming().createdAt == request.time` / `incoming().updatedAt == request.time`.
11. **Unbounded Array / Payload Exhaustion**: Submitting `favoriteGenres` with 50 items, `lyricsLrc` with 100KB text, or `recs` with >100 entries. Rejected by `.size()` bounds.
12. **Blanket Query Scraping, Draft Leak & Counter Inflation**: Querying `playlists` without matching `ownerId == uid || isCollaborative == true`, querying unpublished `musicianTracks` belonging to another user, non-owner editing another musician's track, or inflating `playCount`/`followerCount` by `+999`. Rejected by `allow list`, owner checks, and strict increment gates.
