# Security Specification & Payload-First TDD

## 1. Data Invariants
1. **Strict Owner Isolation (`users/{uid}`)**: Every document and subcollection lives strictly under `/users/{uid}`. Only an authenticated user with a verified email (`request.auth.token.email_verified == true`) whose `request.auth.uid == uid` can read, list, create, update, or delete any document under `/users/{uid}`.
2. **Path Variable Hardening**: Every `{uid}` and child document ID `{docId}` on single-document operations (`get`, `create`, `update`, `delete`) must satisfy `^[a-zA-Z0-9_\-]+$` and `.size() <= 128`.
3. **No Ghost / Shadow Fields**: Every `create` verifies `keys().hasAll([...]) && keys().hasOnly([...])`. Every `update` validates `incoming().diff(existing()).affectedKeys().hasOnly([...])` and runs the entity's `isValid[Entity]` helper.
4. **Immutable Ownership & Creation Timestamps**: `ownerId` (or `uid` on `/users/{uid}`) must match `request.auth.uid` on `create` and cannot change on `update`. `createdAt` must equal `request.time` on `create` and remain unchanged on `update`; `updatedAt` must equal `request.time`.
5. **Bounded Strings & Arrays**: Every string field has an explicit `.size()` upper bound and every array has a `.size() <= MAX` bound with element-type checks.

## 2. "Dirty Dozen" Adversarial Payloads
1. **Unauthenticated read on `/users/userA`**: `request.auth == null` -> `PERMISSION_DENIED`.
2. **Cross-user read on `/users/userA/journalEntries/entry1` by `userB`**: `request.auth.uid != 'userA'` -> `PERMISSION_DENIED`.
3. **Unverified email write on `/users/userA/tasks/t1`**: `email_verified == false` -> `PERMISSION_DENIED`.
4. **UID spoofing on create (`/users/userA/tasks/t1` with `ownerId: 'userB'`)**: `ownerId != request.auth.uid` -> `PERMISSION_DENIED`.
5. **Shadow field injection on create (`/users/userA/vaultItems/v1` with extra `isAdmin: true`)**: fails `keys().hasOnly(...)` -> `PERMISSION_DENIED`.
6. **Shadow field injection on update (`/users/userA/people/p1` updating `ownerId`)**: fails `affectedKeys().hasOnly(...)` and `ownerId == existing().ownerId` -> `PERMISSION_DENIED`.
7. **ID poisoning (`/users/userA/notes/` with 200-char ID or invalid characters)**: fails `isValidId()` -> `PERMISSION_DENIED`.
8. **Resource exhaustion (1MB string in `JournalEntrySummary.summary`)**: fails `summary.size() <= 4000` -> `PERMISSION_DENIED`.
9. **Unbounded array (30 tags in `VaultItem.tags`)**: fails `tags.size() <= 12` -> `PERMISSION_DENIED`.
10. **Array element type poisoning (`VaultItem.tags: [123]`)**: fails `tags[0] is string` -> `PERMISSION_DENIED`.
11. **Backdated `createdAt` spoofing (`createdAt` != `request.time`)**: fails `createdAt == request.time` -> `PERMISSION_DENIED`.
12. **Invalid enum state (`ReviewSuggestion.status: 'hacked'`)**: fails enum allowlist check -> `PERMISSION_DENIED`.
13. **Invalid mood date key, out-of-range rating, or non-0.5 step (`/users/userA/moodRatings/bad-date`, `rating: 11`, or `rating: 7.3`)**: fails `isValidDateKey`, `[1..10]` bounds, and `int(data.rating * 2) == data.rating * 2` -> `PERMISSION_DENIED`.
14. **Cross-user write or shadow field on `lifeChapters` / `lifeProfiles`**: fails `isOwner(uid)` and strict `keys().hasOnly(...)` / `affectedKeys().hasOnly(...)` -> `PERMISSION_DENIED`.
15. **Invalid countdown icon, bad date, or cross-user write on `countdowns`**: fails `isOwner(uid)`, `isValidDateKey(targetDate)`, and curated `icon` enum -> `PERMISSION_DENIED`.
16. **Out-of-range `studyWeeklyGoalHours`, oversized `categoryAreaMap`, or shadow field on `areaSettings`**: fails `isOwner(uid)`, `[1..80]` integer bounds, and `keys().hasOnly(...)` -> `PERMISSION_DENIED`.
17. **Invalid `chapters` range (`endDate < startDate`), invalid color token, shadow field, or cross-user access**: fails `isOwner(uid)`, `data.endDate >= data.startDate`, curated color enum, and strict `keys().hasOnly(...)` -> `PERMISSION_DENIED`.
18. **Invalid `yearlyThemes` doc ID (`latest` vs `2026`), year mismatch, invalid color token, or cross-user access**: fails `isOwner(uid)`, `isValidYearId(yearId)`, `string(data.year) == yearId`, curated color enum, and strict `keys().hasOnly(...)` -> `PERMISSION_DENIED`.
19. **Invalid `visionGoals` enum (`areaId`, `status`, `horizon`), bad `completedAt`, oversized `milestones`, or shadow field injection**: fails `isOwner(uid)`, enum checks, `isValidDateKey(completedAt)`, `isVisionMilestoneList(data)`, and strict `keys().hasOnly(...)` / `affectedKeys().hasOnly(...)` -> `PERMISSION_DENIED`.
20. **Financial credential/card/bank shadow field injection on `moneyTransactions`, `moneySettings`, `moneySavingsGoals`, `moneyDues`, or `moneyWishlist` (e.g. `cardNumber`, `bankAccount`, `cvv`, `bankLogin`)**: fails strict `keys().hasOnly(...)` / `affectedKeys().hasOnly(...)` -> `PERMISSION_DENIED`.
21. **Non-positive amount or invalid enum on `moneyTransactions`, `moneySavingsGoals`, `moneySavingsEntries`, or `moneyDues` (e.g. `amount: -50`, `type: 'transfer'`, `direction: 'stolen'`)**: fails `> 0` bounds and enum checks -> `PERMISSION_DENIED`.
22. **Unsafe `javascript:` / `data:` URL injection or invalid status on `moneyWishlist`**: fails `^https?://.+$` link guard and curated status/priority enums -> `PERMISSION_DENIED`.
23. **Forged update on append-only `moneySavingsEntries` or cross-user read/list/delete across all `money*` collections**: `moneySavingsEntries` denies all `update` calls, and all `money*` collections enforce `isOwner(uid)` + `resource.data.ownerId == request.auth.uid` -> `PERMISSION_DENIED`.
24. **Cross-user access or unverified write on `plannerBlocks` / `plannerTemplates`**: fails `isOwner(uid)` and `resource.data.ownerId == request.auth.uid` -> `PERMISSION_DENIED`.
25. **Reversed or invalid planner block time ranges (`endTime <= startTime`, invalid `HH:MM`, or bad `dateKey`)**: fails `isValidTimeHHMM`, `isValidEndTimeHHMM`, `data.startTime < data.endTime`, and `isValidDateKey` -> `PERMISSION_DENIED`.
26. **Invalid planner block type enum, oversized title/label, or shadow fields on `plannerBlocks`**: fails `isValidPlannerBlockType`, `.size()` bounds, and strict `keys().hasOnly(...)` / `affectedKeys().hasOnly(...)` -> `PERMISSION_DENIED`.
27. **Oversized `plannerTemplates.blocks` (> 48), invalid template block range (`endTime <= startTime`), or oversized template name**: fails list size cap `<= 48`, `isValidPlannerTemplateBlockItem`, and `name.size() <= 120` -> `PERMISSION_DENIED`.
