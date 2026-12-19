# BIBICH Security Specification (Phase 0 — Payload-First Security TDD)

## 1. Data Invariants
1. **PII Isolation**: User email addresses live strictly in `/users/{userId}/private/info` and are readable/writable only by `request.auth.uid == userId` or verified admin (`b54336811@gmail.com`). Public profiles (`/publicProfiles/{userId}`) never contain email or phone fields.
2. **Author & Identity Integrity**: Every created post, comment, like, follow, block, friend request, direct message, report, and player record must match `request.auth.uid` on its owner/author/sender field.
3. **Immutable Ownership & Timestamps**: `createdAt`, `authorId`, `fromId`, `toId`, `userId`, `reporterId`, and `hostId` cannot be altered after creation. `createdAt == request.time` on create; `updatedAt == request.time` on update.
4. **Role / Verification Escalation Guard**: Regular users cannot set `verified: true` or `banned: true` on their own profile creation or update; only verified admin can modify moderation flags.
5. **Bounded Arrays & String Sizes**: Every string enforces `.size()` limits matching `firebase-blueprint.json`. `images` arrays are capped at `<= 6` strings.
6. **Terminal State Locking**: Reports reaching `resolved` or `dismissed` and friend requests reaching `accepted` or `declined` cannot be transitioned by non-admins.
7. **Scoped Private List Queries**: `dmThreads`, `messages`, `friendRequests`, `friendships`, `blocks`, `notifications`, and `reports` enforce `resource.data` membership/ownership on `allow list` — zero blanket `isSignedIn()` reads.
8. **Room Access**: Both `bunnyRooms` and `horrorRooms` validate document IDs (`^[A-Z0-9]{4,8}$`), enforce player ownership on `/players/{playerId}`, and restrict admin/host transitions.

## 2. Dirty Dozen Attack Payloads (All Must Return `PERMISSION_DENIED`)
1. **PII Scrape**: Non-owner authenticated user reads `/users/victimUid/private/info`.
2. **Self-Verify Escalation**: User updates `/publicProfiles/myUid` with `{ verified: true }`.
3. **Ghost Shadow Field**: User creates `/posts/p1` with extra `{ isAdminFeatured: true }`.
4. **Post Author Spoofing**: User creates `/posts/p2` with `authorId: "someoneElse"`.
5. **Timestamp Forgery**: User creates `/posts/p3` with `createdAt: "2020-01-01T00:00:00Z"` instead of `request.time`.
6. **Unbounded Image Array**: User creates `/posts/p4` with 10 image URLs (limit is 6).
7. **DM Impersonation**: User creates `/dmThreads/a_b/messages/m1` with `fromId: "victimUid"`.
8. **Unauthorized Thread List**: User lists `/dmThreads` without filtering to threads containing their UID.
9. **Report Reopen Tamper**: Regular user updates a `resolved` report back to `status: "open"`.
10. **Friend Request Forgery**: User creates `/friendRequests/victim_target` with `fromId: "victim"`.
11. **Room Player Hijack**: User writes `/horrorRooms/HRS1/players/otherUid` with `request.auth.uid != "otherUid"`.
12. **ID Poisoning**: User creates `/posts/` with a 1500-character document ID containing invalid characters.

## 3. Verification
Rules are audited against `@firebase/eslint-plugin-security-rules` (zero errors/warnings) before finalizing `firestore.rules` and deploying via `fax.DeployRules`.
