# Local Profiles (Multi-User) — Focus

**What:** up to 5 local profiles per installation share one Focus app on one
device. Each profile has its own name, avatar, settings and personal records.

**What it is not:** no accounts, passwords, login, backend, cloud sync or
Internet requirement. Profiles separate personal data inside one browser
profile/device; anyone with access to the device can switch profiles. They are
not a security boundary.

## 1. Data ownership

| Scope | Data |
|---|---|
| Profile-owned | Workouts, measurements, rest days (`rests_p`), recovery records/settings, My Workouts exercises/groups/plans/overrides, goals, body info (age/height/weight unit), language, theme, custom theme, `dayNotes`, `lastView`, onboarding/reminder preferences and every other setting in the profile's `settings` object |
| Application-wide | IndexedDB schema/version, `appmeta` (`activeProfileId`, `legacyMigrated` = id of the profile that owns migration copies), built-in read-only catalogs (i18n dictionaries, avatars, exercise starter library), Service Worker caches, localStorage theme pre-paint cache |

Built-in starter My Workouts content is seeded per profile (guarded by the
profile's own `myWorkoutsStarterSeeded` marker), so deleting it in one profile
never affects another.

## 2. IndexedDB schema (database `focus-tracker`, version 4)

| Store | Key | Notes |
|---|---|---|
| `profiles` | `id` | `{ id, name, avatar, createdAt, updatedAt, settings }` |
| `appmeta` | `k` | `activeProfileId`, `legacyMigrated` (profile id that owns the legacy migration copies) |
| `workouts` | `id` | records carry `profileId`; index `profileId` |
| `measurements` | `id` | records carry `profileId`; index `profileId` |
| `rests_p` | `key` (`profileId\|date`) | profile-scoped rests; index `profileId` |
| `settings` | `k` | legacy `app` record + per-profile My Workouts keys `mw:<profileId>:<code>:<id>` |
| `rests` (legacy) | `date` | migration recovery copy; cleared with the owning profile's deletion or full reset |

- Profile IDs are generated once (`pf-<timestamp>-<random>`) and never change
  when a profile is renamed or its avatar changes.
- Avatars: exactly ten built-in IDs — `avatar-01-dumbbell`,
  `avatar-02-trophy`, `avatar-03-running`, `avatar-04-barbell`,
  `avatar-05-kettlebell`, `avatar-06-squat`, `avatar-07-pushup`,
  `avatar-08-stopwatch`, `avatar-09-shaker`, `avatar-10-weight-plate` — each
  is a standalone local SVG illustration (256×256, own background and
  subject) in `app/icons/avatars/`. Profiles store only the stable avatar id,
  never SVG markup or image data. No uploads or downloads.
- Avatar registry: `app/js/avatars.js` (`Focus.Avatars`) is the single source
  of truth for ids, file paths, English/Spanish label keys and legacy aliases.
  `Focus.Avatars.resolveMap(profiles)` returns a safe display avatar per
  profile without writing to storage: current ids stay, old ids from the
  first avatar build (`dumbbell`, `trophy`, `shoe`, `barbell`, `kettlebell`,
  `stopwatch`) map to the new ids, and retired ids (`bicycle`, `heart`,
  `flame`, `medal`) get the first free avatar. New profiles always store the
  canonical id. See Section 2.1 to add a new avatar.
- Unique avatar per profile: an avatar used by one profile is hidden from the
  picker for other profiles. `Focus.Profiles.availableAvatars(profileId?)`
  returns the free ones (plus the profile's own avatar when editing) and
  `avatarTaken(avatar, exceptProfileId?)` checks usage. Creating or editing a
  profile with an avatar owned by another profile returns `AVATAR_TAKEN`.
  Deleting a profile frees its avatar again. With 5 profiles maximum, 10
  avatars always leave at least 5 free.
- Maximum 5 profiles, enforced in `Focus.Profiles` (business logic), not only
  in the UI. The sixth creation returns `{ ok: false, code: "LIMIT" }`.

## 3. Architecture

| Piece | Path |
|---|---|
| Store (isolation boundary, only file touching IndexedDB) | `app/js/store.js` |
| Profile business rules (`Focus.Profiles`) | `app/js/profiles.js` |
| Switcher, setup wizard, Settings UI (`Focus.UI.*`) | `app/js/ui/views/profiles.js` |
| Avatar registry (`Focus.Avatars`) | `app/js/avatars.js` |
| Avatar illustrations (10 local SVG files, precached) | `app/icons/avatars/` |
| Dictionaries (names `profiles.avatar.*`) | `app/js/i18n/{en,es}/profiles.js` |
| Styles | `app/css/settings.css` |

**`Focus.Profiles`** — `MAX_PROFILES`, `AVATARS`, `DELETE_WORD "eliminar"`,
`list`, `count`, `canCreate`, `getActive`, `getById`, `cleanName`,
`validAvatar`, `canonicalAvatar`, `avatarTaken`, `availableAvatars`,
`createFirstProfile({name, avatar})`, `createProfile({name, avatar})`,
`updateProfile(id, {name, avatar})`, `switchProfile(id)`,
`deleteProfile(id, confirmWord)`.

**`Focus.Avatars`** — `LIST`, `IDS` (`AVATARS`), `LEGACY`, `byId(id)`,
`canonical(id)` (current or legacy id → canonical id, `""` when invalid),
`valid(id)`, `file(id)` (`app/icons/avatars/<file>`), `labelKey(id)`,
`resolveMap(profiles)` (safe unique display avatar per profile, read-only),
`resolve(avatar, profiles, profileId)`.

**Store API** — `profiles`, `activeProfileId`, `needsProfileSetup`,
`setupLanguage`, `getActiveProfile()`, `getLegacySettings()`,
`installFirstProfile()`, `addProfile()`, `updateProfileRecord()`,
`activateProfile()`, `purgeProfile()`.

**Isolation boundary:** the Store loads only the active profile's records into
the in-memory `state` (`workouts`, `measurements`, `rests`, `mw*`, `settings`).
Every engine and view keeps reading those arrays unchanged, so stats, charts,
PDF/Excel/CSV exports, Calendar, Recovery, Progress, Goals and My Workouts
operate only on the active profile. Writes stamp `profileId` automatically.
Updates and deletes check ownership and reject records that belong to another
profile (they return `null`/`false`). UI modules never filter by `profileId`
themselves.

## 2.1 Adding a future avatar

1. Add the illustration at `app/icons/avatars/avatar-NN-name.svg`
   (`viewBox="0 0 256 256"`, square, complete own background, no external
   resources/fonts/scripts, no embedded raster images).
2. Add one entry to `LIST` in `app/js/avatars.js` with the stable `id`
   (`avatar-NN-name`), `file`, `labelKey` and any `legacy` aliases.
3. Add the English and Spanish labels under `profiles.avatar.<name>` in
   `app/js/i18n/en/profiles.js` and `app/js/i18n/es/profiles.js`.
4. Add the SVG to `sw.js` `PRECACHE`, bump `sw.js` `CACHE_VERSION`, bump the
   `app/js/avatars.js` cache-buster in `index.html`/`sw.js`/the smoke test,
   and update the checks that expect ten avatars.
5. Never rename or reuse an existing id: stored profiles reference it.

## 4. Legacy migration (existing installations)

During `Store.init()` on schema v4:

1. If no profile exists and legacy data is found (the legacy `settings` `app`
   record, `/rests`, `/workouts` or `/measurements` records, or legacy
   `mw:<code>:<id>` keys), `Store.init()` returns `needsProfileSetup =
   "migration"` and `setupLanguage` from the legacy `settings.language`. No
   view, tour or dashboard starts.
2. The app shows a single identity screen (name + avatar) with a notice that
   all existing data will belong to this first profile.
3. `createFirstProfile` creates the profile (inheriting the legacy settings,
   including language and theme), then runs one IndexedDB transaction that:
   stamps `profileId` on all workouts/measurements, copies rests into `rests_p`
   with `key = profileId|date` and `profileId`, moves `mw:<code>:<id>` keys to
   `mw:<profileId>:<code>:<id>` (delete + put), and marks
   `appmeta.legacyMigrated = <profileId>` and `appmeta.activeProfileId`.
4. The legacy `rests` store, the legacy `settings` `app` record and legacy
   `mw:` values stay in place as a recoverable copy. The migration is
   idempotent: once a profile exists the migration never runs again, so
   reloads cannot duplicate profiles or rows. When the owning profile is
   deleted (`purgeProfile`) or fully reset (`resetAll`), those legacy copies
   are removed in the same IndexedDB transaction; other profiles are never
   touched. If the owner is deleted while other profiles remain,
   `legacyMigrated` moves to the first remaining profile (the copies are
   already gone, so a later cleanup is harmless).
5. The app reloads and opens normally with all IDs, relationships and
   preferences preserved.

A fresh installation with no legacy data returns `needsProfileSetup = "new"`
and shows the optional setup wizard (Section 5).

**Preview schema v4 databases:** earlier preview builds created a v4 database
with a different store set (for example `mw_exercises` instead of `profiles`,
`appmeta` and `rests_p`). When `Store.init()` opens such a database and any
required store is missing, it closes the connection and reopens it at
`version + 1` so `onupgradeneeded` creates the missing stores and indexes. All
existing records and preview stores are preserved; a missing-store transaction
error cannot happen.

## 5. First-launch onboarding

Order: profile creation → optional info → optional goals → optional rest days
→ review/finish → existing guided tour → Dashboard.

- Step 1 (required): language (English/Spanish, applied immediately) and
  profile name and one avatar.
- Step 2 (optional): age (10–100), height + unit, current weight + unit
  (stored with the existing settings and measurement model). Height and weight
  allow up to 3 integer digits and 2 decimals, and keep their physical value
  when the unit changes. The onboarding weight measurement is marked in
  `onboardingWeightMeasurementId` so it alone does not trigger the backup
  reminder banner.
- Step 3 (optional): daily calories (50–10000), daily workout minutes
  (5–720), weekly workouts (1–7) and target weight + unit (stored in
  `goals.weight` / `goals.goalWeightUnit`).
- Step 4 (optional): planned rest days per week (`setAllowedRest`). The
  selection is linked to the weekly workouts goal (`7 - workouts`): entering
  weekly workouts preselects the matching rest days, and choosing rest days
  updates the weekly goal preview.
- Step 5: review summary; Back to edit or Finish. Limit values match
  `Store.SETTING_LIMITS`.

Every optional step has Back/Next/Skip; a profile with only a name and avatar
is valid. All strings are localized in English and Spanish. The setup dialog
starts at the top on short screens so content scrolls instead of clipping,
traps Tab/Shift+Tab focus inside it, and marks the background inert until it
closes. Custom select popups layer above the setup overlay. After Finish the
first profile has `onboardingSeen = false` for new installs (so the existing
tour runs once), while a migrated installation keeps its previous
`onboardingSeen` value.

## 6. Switching, last view and settings

- On desktop the sidebar footer has a square avatar button
  (`#profileSwitcherBtn`). Below 1024px the top app bar shows the active
  profile avatar on the left (`#appbarProfileBtn`). Both buttons reuse the
  same shared popover (`#profilePopover`), which lists all profiles, the
  active marker and **Manage Profiles** (opens Settings → Profiles). The
  standalone theme toggle was removed; theme mode and palette are in
  Settings → Preferences.
- `Focus.App.switchProfile(id)` → `Focus.Profiles.switchProfile(id)` activates
  the profile in `appmeta`, loads its settings and data, then
  `App.refreshAfterProfileChange()` applies its theme, language, units and last
  valid view, resets the year to the current calendar year and re-renders the
  UI.
- `lastView` is saved in `showView()` for valid regular views only and
  validated against `VIEW_META`; unknown or missing values fall back to
  `dashboard`.
- Language and theme are per profile: switching updates `Focus.I18n`, theme
  attributes and the pre-paint `localStorage["focus:prefs"]` cache. A profile
  with no valid saved theme mode defaults to dark; an explicit saved
  light/dark/system preference is preserved.

## 7. Settings → Profiles management

New **Users** tab in Settings (Spanish: **Usuarios**, titled "Profiles on this device"):

- List all profiles with avatar, name, active pill; Switch, Edit, Delete.
- **Create profile**: name + avatar; empty profile with its own settings and
  starter My Workouts (never copies another profile's records). Hidden with a
  localized limit note at 5 profiles. The avatar picker only shows avatars
  not used by another profile. After creation the new profile becomes active
  and opens the optional setup wizard (About, Goals, Rest days, Review);
  Finish reloads the app and starts the guided tour once because the new
  profile starts with `onboardingSeen = false`.
- **Edit profile**: name and avatar only; ID and records are untouched. The
  profile keeps its own avatar; avatars used by other profiles are rejected.
- **Delete profile**: warning listing the deleted data types (workouts,
  measurements, rest days, recovery, My Workouts, goals, settings). Deletion
  requires typing exactly `eliminar` (case-sensitive, no trimming); anything
  else returns `BAD_CONFIRM`. `purgeProfile` deletes only that profile's rows,
  its `mw:<profileId>:` keys and — when it owns them — the legacy `rests`,
  `settings:app` and legacy `mw:` copies in one transaction; other profiles
  are preserved. If the active profile is deleted, its localStorage theme
  cache is cleared and the first remaining profile is activated.
  Deleting the last remaining profile is rejected (`LAST_PROFILE`).
- **Delete all local data → Also delete my profile:** the confirmation modal
  in Data → Advanced offers an unchecked *Also delete my profile* checkbox.
  It deletes only the active profile with all of its data through
  `Profiles.deleteProfile` (other profiles stay intact), changes the required
  confirmation word from `delete` to `eliminar`, disables and clears the My
  Workouts checkbox, and is disabled with a note for the last remaining
  profile. The app then activates the first remaining profile and refreshes.

## 8. Exports, imports and backups

- JSON backup (`exportBackup()`) is `version: 2`, adds `profile: { name,
  avatar }`, and stamps `profileId` on the active profile's records. It never
  contains another profile's data.
- Excel, CSV and PDF exports read only the active profile's in-memory Store
  data.
- Import always targets the **active profile**. The Data view preview states
  the target profile. Legacy single-user backups (`version: 1`, no
  `profileId`) import into the active profile; imported records are stamped
  with its ID. If an incoming ID already exists and is owned by another
  profile, a fresh ID is assigned so the other profile's record is never
  overwritten. Settings from a backup merge into the active profile only.
- My Workouts export carries the active profile's `exercises/groups/plans/
  overrides`; import restores into the active profile only.
- **Limitation:** there is no full all-profiles backup/restore file yet. To
  move or protect all profiles, export each profile separately (switch to it
  first) or rely on the browser's site data backup.

## 9. Future features — mandatory rules

Every new feature must classify its data as **profile-owned** or
**application-wide** and follow the same boundary:

1. Read and write personal data only through the profile-aware Store; never
   access IndexedDB directly and never filter by `profileId` in a view.
2. New profile-owned records must be stored with `profileId = activeProfileId`
   and, if a new store is added, bump the DB version with a data-safe
   migration and a `profileId` index.
3. Any new export/report/search/statistic must use only active-profile data.
4. Tests must cover profile isolation (A cannot see/edit/delete B's data),
   profile switching refresh, settings independence and exports. See the
   multi-profile block in `app/tests/smoke-test.html` and the offline profile
   flow in `app/scripts/run-pwa-test.mjs`.

Permanent rules also live in the root `AGENTS.md` under **Multi-Profile
Architecture Rules**.

## 10. Tests

```bash
"$FREEBUFF_BUN" app/scripts/quick-check.mjs      # refs, precache, i18n
"$FREEBUFF_BUN" app/scripts/run-smoke.mjs        # includes multi-profile suite
"$FREEBUFF_BUN" app/scripts/run-pwa-test.mjs     # first-launch wizard, PWA/offline, file://
```

Smoke coverage: fresh boot creates the first profile automatically; legacy v3
fixture migration (workouts, measurements, rests, My Workouts, Spanish
language, dark theme, units, goals); idempotent reload; profile creation,
limit 5 vs 6th `LIMIT`; isolation of records, custom content, settings,
theme/language; cross-profile update/delete rejection; switcher popover and
Settings → Profiles HTML; profile editing; wrong/exact confirmation word
deletion, active-profile fallback, last-profile protection; backup v2, CSV
scope, legacy backup import, ID collision safety.

Avatar coverage: the smoke suite checks the ten stable ids, local SVG paths,
localized English/Spanish names, that each SVG file loads with a square
`256` viewBox and no external requests, legacy-id mapping and safe unique
fallbacks, canonical storage, uniqueness/`AVATAR_TAKEN`, picker filtering,
and rendered `<img>` markup. The PWA test checks the ten-avatar setup wizard,
the switcher image, and that all ten SVGs load from the Service Worker cache
while offline; it also runs under `file://`.

PWA test coverage: first-launch wizard through the real UI (Dashboard is not
shown before), schema v4, offline profile creation/switch/delete, offline
theme-independent avatar SVG loading, profile and data persistence across
reloads, updates and `file://`.
