---
title: A Local-First Workout Tracker PWA, Day One
slug: a-local-first-workout-tracker-pwa
publishedAt: 2026-10-21T18:00:00Z
categories: [lofi, frontend, projects]
summary: Laying the foundation for an offline workout tracker on SvelteKit, Dexie and Zod, and what iOS and a shared github.io origin forced me to decide on day one.
---

# A Local-First Workout Tracker PWA, Day One

Back in January I wrote about [Mnemos](https://bruno-fernandes.dev/blog/mnemos-a-local-first-ai-powered-app), a note-taking app where the device is the source of truth. I wanted to try the same idea on something with harsher constraints, and a workout tracker fits: you use it in a gym basement with bad signal, on a phone, between sets, usually with sweaty hands. If saving a set has to wait on the network, the app is useless.

So yesterday I started one. The rules are the same as Mnemos, only stricter: **no backend, no account, no paid APIs**. Data lives in IndexedDB, the app is a static PWA, and it should work fully offline after the first load on iPhone, Android and desktop.

The other idea I want to explore is plan import. Instead of building a routine editor first, the app defines a documented JSON format, so you can ask any AI assistant for a training plan in that format and paste it in. The app itself never calls an AI API.

[Repository](https://github.com/brunocpf/local-first-workout-tracker-pwa) (MIT).

To be clear about where it stands: this was one day of work, and most of it went into the parts that are hard to change later. The screens are still placeholders. What exists is the PWA shell, the storage layer and data model, the import schema with tests, CI, a GitHub Pages deploy, and a stack of docs and decision records. This post is about the decisions, since they're the interesting part so far.

## Stack

- SvelteKit 3 (Svelte 5) as a static SPA (`adapter-static`, SSR off)
- Dexie 4 over IndexedDB
- Zod 4 for the import format
- Vite 8, Vitest 5, ESLint, Playwright (Desktop Chromium, Pixel 7 and WebKit/iPhone 15 emulation)
- A hand-written service worker
- GitHub Pages, deployed by a workflow on push to `main`

## React for a few minutes

The first commit was a Vite + React + TypeScript scaffold. About six minutes later the next commit switched the UI to SvelteKit. The reasoning is in ADR 0002:

- The active-workout screen is the core of the app, and it updates constantly: tick a set, edit a weight, a rest timer counting down. With fine-grained reactivity those updates don't re-render the whole workout.
- The app is form-heavy and needs routing for five tabs plus detail pages. The React scaffold was plain Vite with no router, so I'd have been adding one anyway.
- No SSR is needed. SvelteKit with `adapter-static` gives me routing and a build pipeline without a server.

Dexie, Zod and the domain code didn't care, because none of it imports the UI framework. That was a rule from the start: domain logic goes in `src/lib` as plain TypeScript, and components never query Dexie directly.

Being on the newest majors had a cost. SvelteKit 3 removed `$lib`, so domain code is imported through package.json `imports` as `#lib/*`. `@vite-pwa/sveltekit` doesn't support Kit 3 yet, so the service worker is written by hand. And TypeScript is held at 6.x because `svelte-check` doesn't support 7 yet.

## Designing for iOS first

iOS is the weakest PWA platform, so I wrote down what it can't do before writing any feature code. `docs/browser-limitations.md` has a table per platform, and the iOS column drives most of the design:

- **No guaranteed timer alerts.** An installed PWA on iOS is suspended soon after you leave it, and there are no scheduled local notifications. A rest timer can't promise to buzz you on a locked screen.
- **No `navigator.vibrate`.** Haptics are optional everywhere, so every cue needs a visual or audio version.
- **Storage can be evicted**, and the installed app's storage is separate from the Safari tab's. Data saved in one doesn't show up in the other.
- **No install prompt.** It's Share → Add to Home Screen, so `beforeinstallprompt` is Chromium-only and can't be relied on.

A few rules follow from that table. The rest timer stores an end instant instead of counting ticks, so it's correct whenever the app comes back to the foreground, even if JavaScript was frozen in between:

**src/lib/restTimer.ts**

```ts
/** Timer state is a stored end instant, never interval ticks; the UI just re-reads `remainingSeconds`. */
export function startRestTimer(durationSeconds: number, now = Date.now()): RestTimer {
  return { endsAt: new Date(now + durationSeconds * 1000).toISOString(), durationSeconds };
}

export function remainingMs(t: RestTimer, now = Date.now()): number {
  return Math.max(0, t.pausedRemainingMs ?? Date.parse(t.endsAt) - now);
}
```

Pause, resume and the "+15s" button are small pure functions over that same object, which makes them easy to unit test.

For eviction, the app asks for persistent storage with `navigator.storage.persist()`, will show the result in settings, and treats JSON backups as a first-class feature rather than an afterthought. Backup and restore are only specified so far (Web Share API with a file on mobile, a download on desktop, all-or-nothing validated restore), but they're in the MVP for a reason.

## Never lose a set

The active workout lives in memory as Svelte `$state` and is written through to Dexie on every mutation: completing or deleting a set is saved immediately, text fields on change or blur, and a `visibilitychange` → `hidden` flush covers the rest. There are no `unload` or `beforeunload` handlers, since mobile browsers don't fire them reliably. On launch, the app restores whatever session is still active.

One detail worth knowing: Svelte 5 `$state` objects are proxies, and IndexedDB's structured clone throws `DataCloneError` on them. Since the model is JSON-only (no `Date`, no `Map`), every write goes through a JSON round-trip:

**src/lib/storage/sessions.ts**

```ts
const toPlain = <T>(v: T): T => JSON.parse(JSON.stringify(v));

export async function saveSession(session: WorkoutSession, now = new Date()): Promise<WorkoutSession> {
  const plain = toPlain(session);
  plain.exerciseIds = exerciseIdsOf(plain);
  plain.updatedAt = now.toISOString();
  return db.transaction("rw", db.sessions, async () => {
    if (plain.status === "active") {
      const other = await activeRange().filter((s) => s.id !== plain.id).first();
      if (other) throw new ActiveSessionExistsError(other.id);
    }
    await db.sessions.put(plain);
    return plain;
  });
}
```

The "only one active session" check happens inside the same transaction as the write, so it also holds across two open tabs. Sessions copy their prescription (sets, rest, superset group, names) from the routine instead of pointing at it, so editing a routine later never rewrites history. The worst case on a hard kill is losing the last unflushed keystroke, never a completed set.

## Everyone on github.io shares one origin

This is the one I didn't see coming. The app is deployed as a GitHub Pages project site at `brunocpf.github.io/local-first-workout-tracker-pwa/`. Storage in the browser is scoped by origin, not by path, and every project site I host on GitHub Pages has the same origin: `brunocpf.github.io`. They all share one IndexedDB namespace and one Cache Storage.

That breaks two defaults. A Dexie database called something generic like `app` could collide with another project's database. Worse, the usual service worker cleanup ("on activate, delete every cache that isn't the current one") would wipe the caches of unrelated apps on the same origin.

So the database gets an app-specific name that must never change, because renaming it would strand existing data in the old one:

**src/lib/storage/db.ts**

```ts
// The app is served from github.io, whose IndexedDB namespace is shared by every project site of
// the same user (brunocpf.github.io). The name must stay app-specific, unique and STABLE: renaming
// it later would silently strand existing user data in the old database.
export const DB_NAME = "workout-tracker";
```

And the service worker only deletes caches carrying its own prefix:

**src/service-worker/index.ts**

```ts
const CACHE_PREFIX = "workout-tracker-";
const CACHE = `${CACHE_PREFIX}${version}`;

sw.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith(CACHE_PREFIX) && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => sw.clients.claim()),
  );
});
```

The same fact has a second consequence: the data is tied to that origin. If the app ever moves to its own domain, nothing follows it. The plan for that is export on the old origin, restore on the new one, which is one more reason backups are in the MVP.

## The service worker

A few other things in ADR 0003 took more thought than I expected:

- **Every navigation gets the cached app shell**, not only offline ones. GitHub Pages answers `/history` with a 404 page, so the shell is adapter-static's `404.html` fallback, fetched by hand at install and stored as a 200 response (`cache.addAll()` rejects the 404 status). The root route is prerendered so the start URL itself returns 200.
- **`ignoreVary` on cache lookups.** Module scripts send an `Origin` header and dev servers reply with `Vary: Origin`, so without it the cache never matched.
- **No `skipWaiting()` on install.** A new version waits until the user taps "Reload" on an update banner, so it can't delete route chunks the open page still needs. There's a hook to hide that banner during an active workout, to be wired up once the logger exists.
- **A strict CSP** emitted as a meta tag: no remote scripts, `connect-src 'self'`. An e2e test fails on any console error, which includes CSP violations.

Playwright runs the production build in Desktop Chromium, a Pixel 7 profile and WebKit with an iPhone 15 profile, covering tabs, deep-link reloads and offline reloads. WebKit emulation isn't an installed PWA on a real iPhone, though, so device checks stay on the checklist.

## Plans from any AI assistant

The import format is a public contract with its own spec (`docs/import-schema.md`) and a Zod schema behind it. A program has routines, routines have exercises, and each exercise has either a `sets` shorthand or an explicit `setList` (for warm-ups followed by working sets), never both. Exercises are referenced by catalog `id` or by free-text `name`, and unresolved names get settled in an import preview. The app never invents ids.

Since the input comes from an LLM, it's treated as untrusted. There's a 1,000,000-byte limit, every string has a length cap, `source.url` must be `http:` or `https:` (a plain URL check would accept `javascript:`), and imported text is never rendered as HTML (`svelte/no-at-html-tags` is a lint error). Unknown fields are dropped and reported as warnings instead of failing, since a model adding something like a `tempo` field shouldn't sink the whole plan:

**src/lib/imports/programSchema.ts**

```ts
const routineExercise = object({
  exercise: exerciseRef,
  supersetGroup: z.string().min(1).max(30).optional(),
  restSeconds: z.number().int().nonnegative().max(3600).optional(),
  sets: z.number().int().positive().max(50).optional(),
  setList: z.array(object(setFields)).min(1).max(50).optional(),
  ...setFields,
}).superRefine((e, ctx) => {
  if ((e.sets === undefined) === (e.setList === undefined))
    ctx.addIssue({ code: "custom", message: 'provide exactly one of "sets" or "setList"', path: [] });
  // ...
});
```

The schema is built twice, once with strict objects. The strict pass exists only to list unknown keys as warnings; the normal pass produces the data.

## What's next

ADR 0005 re-cut the MVP into a vertical slice: a seed catalog of about 100 exercises, a workout logger with previous values and the rest timer, history, recovery of interrupted sessions, routines via JSON import, and full backup and restore. A routine builder, charts and the "generate a plan with AI" prompt helper come after that. The first real milestone is installing it on an actual iPhone and Android phone and checking that IndexedDB survives, before trusting it with any training history.
