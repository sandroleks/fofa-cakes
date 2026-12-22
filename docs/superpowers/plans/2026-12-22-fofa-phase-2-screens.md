# Fofa phase 2: the new screens. Implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Oksana can do everything the old app does, in the new light pink design, on her Android phone: price cakes, enter recipes quickly, keep her pantry, and make menu posters and tickets, with her data still readable without internet.

**Architecture:** The whole workspace (settings, pantry, cakes) is one cached query, saved on the device so it opens offline. Every change goes straight to Supabase and then refreshes that query. Unsaved cake edits are kept on the device until she saves or discards them. Poster and ticket drawing is ported from the old app.

**Tech stack:** Phase 1's stack, plus wouter (page addresses), TanStack Query with an IndexedDB cache, idb-keyval, vite-plugin-pwa, Fontsource fonts, lucide icons, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-22-fofa-rework-design.md`, phase 2. **Look:** style A, "Glaze", on the "Fofa style directions" canvas.

## Global constraints

- `fofa-cakes` is a **public** repo. Never commit a secret key, a password, a real email address, or anything in `private/`.
- Work on the branch `rework`. `main` is the live app and stays untouched. No database change is planned in this phase; the migrations are already live, so never edit them. If one is needed, stop and ask.
- Local Supabase only. Never use `--remote`, `db push` or `config push`.
- Nothing is rounded when calculating or saving. Round only for display, and when she scales a recipe.
- Money looks like `64,89 €`. Numbers accept a comma or a dot. All text is in English, with ’ and … as written here.
- Two fonts: **DM Serif Display** for page and cake titles only, **Figtree** for everything else, numbers included (`font-variant-numeric: tabular-nums`). Posters and tickets keep their own fonts.
- Main text 17 px, nothing below 14 px, prices 22 px or larger. Inputs are at least 16 px, or phones zoom in.
- Touch targets at least 44 px; main buttons 52 px. Text contrast at least 4.5:1.
- "You keep" and "You lose" are always written out, never shown by colour alone.
- Nothing is ever erased: deleting hides, and always offers Undo.
- `legacy/` stays unchanged. It is the reference for prices and posters.
- Commits only as `sandroleks`. Install the exact versions in task 1.

## The bar: as good as the best apps on her phone

The owner asked for best-in-class UI and UX on 2026-12-22. Use what works in well-known apps, in Fofa's own look; never copy another product's design. Every screen is built and reviewed against these rules. The approved look and texts win where they differ, and no rule here adds a feature by itself.

**It feels instant** (Linear, Things)
- Every tap shows a response within 100 ms: a pressed state on everything tappable, no grey tap flash.
- Changes appear at once and save in the background. If the database refuses one, the screen goes back to the stored value and says so. If the connection drops, the change stays on screen, is kept on the phone, and is sent as soon as possible, with "Not saved yet. Fofa keeps trying." Exception: the recipe editor, which has its own Save.
- No full-screen spinners. Show cached content; only a first-ever load may show a quiet placeholder in the shape of the page. A "Saving…" text appears only after 400 ms.
- Nothing jumps: content never moves under her finger when data, fonts or messages arrive.

**Undo instead of "Are you sure?"** (Gmail)
- Act first, offer Undo. Ask beforehand only when Undo is impossible, or when others are affected.

**Made for one thumb** (Google Maps, Airbnb)
- The main action sits in the lower half, or stays reachable while scrolling. Panels open from the bottom, follow the finger, and close when dragged down.
- Lists keep their scroll position when she comes back. On long pages the title shrinks into a slim bar that stays.

**Numbers are effortless** (Revolut, Wise)
- The right keypad opens at once, the text in the field is selected on focus, and the result updates with each digit. "You keep" moves smoothly to its new value instead of blinking.
- The field in use is never hidden behind the keyboard, and `enterkeyhint` names the next step ("next", "done", "search").
- A handy round price is one tap away: next to "Use this", "Round to 65 €" when the suggested price isn't already round (up to the next whole euro).

**It remembers for her** (Spotify, Google search)
- Before she types, the ingredient search shows the ones she uses most. The part of a name that matches is bold.
- Sensible starting values everywhere: her usual costs, the pantry's unit, today's date.

**One clear thing per screen** (Apple, Airbnb)
- One main button, one number that stands out. Everything else is quieter in size and colour. If two things compete, one of them is wrong.
- Spacing comes in steps of 4 px. Things that belong together sit closer than things that don't. Edges line up.
- Rare actions live under "More actions".

**It speaks like a person**
- Buttons say what happens: "Add cake", not "Submit". Errors say what to do next, beside the field, only after she leaves it or tries to save.
- Empty screens explain what goes there and offer the first step.

**Motion explains, never decorates**
- 150 to 250 ms, ease-out. Opening a cake moves forward and going back moves back; panels rise. With "reduce motion" on, changes are immediate.

**It works for everyone**
- Usable by keyboard and screen reader, at 200 % text size, in bright kitchen light, and with wet or floury hands: big targets, at least 8 px between them, and nothing important behind a swipe or a long press alone.

**How each screen is checked.** Before a screen counts as done, its builder goes through the main job on a 390×844 touch screen, counts the taps, and records them in the report. The reviewer opens the screenshots, does the same job, and gives a verdict on each heading above. "It works" is not enough: anything a careful designer would send back is a finding.

| Job | Target |
|---|---|
| Open the app and see what to charge for a cake | 1 tap |
| Change a price | 2 taps and the digits |
| Add an ingredient already in the pantry | a few letters, Enter, the amount, Enter |
| Change what flour costs | 3 taps and the digits |
| Get a ticket ready to send | 2 taps from the cake |

## What was already checked

The code listed in full below was written and tested in a scratch copy on 2026-12-22: 50 unit tests and 7 tests against a local Supabase pass, and the planned libraries type-check and build together (about 1 MB for offline use). Two findings shaped the plan:

- **Offline sign-in trap.** With no connection and an expired session, supabase-js reports "no session". Without `whoIsHere` (task 2), Oksana would see a sign-in page instead of her cakes.
- **Lost replies.** If a save arrives but its answer doesn't, a retry is refused as "changed elsewhere". `trySave` (task 2) recognises her own change.

Screens are described by structure, exact text, behaviour and tests rather than finished markup. The person building them writes the markup, using the shared parts from task 1.

## Files

| Path | Responsibility |
|---|---|
| `src/ui/` | Tokens, buttons, fields, sheet, toast, navigation, page header |
| `src/domain/recipe.ts`, `search.ts`, `format.ts` | New cakes, scaling, checks, search, texts. Pure |
| `src/data/account.ts`, `drafts.ts`, `changes.ts`, `store.tsx` | Who is here, unsaved edits, saving, the cached workspace |
| `src/screens/<Name>/` | One folder per screen, with its own `.module.css` |
| `src/artwork/` | Poster and ticket drawing, ported |
| `src/import/backup.ts` | Her export file |
| `tests/e2e/` | Browser tests against a local Supabase |

`src/app/App.tsx` becomes the sign-in gate and the routes. `src/app/MoveData.tsx` moves to `src/screens/MoveData/` and keeps its behaviour.

## Page addresses

| Address | Screen |
|---|---|
| `/` | Cakes |
| `/cakes/new`, `/cakes/:id/edit` | Edit cake |
| `/cakes/:id` | Cake |
| `/pantry`, `/menu`, `/settings`, `/settings/deleted` | The rest |

Android's back button must always go to the previous screen, and closes an open sheet first.

---

### Task 1: Look and shared parts

**Files:**
- Create: `src/ui/tokens.css`, `src/ui/base.css`, `src/ui/{Button,Field,NumberField,Sheet,Toast,Nav,Page}.tsx` with `.module.css` files, `playwright.config.ts`, `tests/e2e/session.ts`, `tests/e2e/shell.spec.ts`
- Modify: `package.json`, `vite.config.ts`, `tsconfig.json`, `vercel.json`, `.gitignore`, `src/app/App.tsx`, `src/app/main.tsx`
- Delete: `src/app/app.css`

**Interfaces, produced:**

```tsx
<Button kind="primary" | "outline" | "quiet" | "danger" icon={LucideIcon} full busy="Saving…">  // plus button props
<IconButton label="More actions" icon={LucideIcon} />            // 44 px, label is required
<Field label hint error>{(id, describedBy) => <input … />}</Field>
<NumberField label value={number | null} onChange={(value: number | null, valid: boolean) => void} unit="€" error hint big />
<Sheet title open onClose>…</Sheet>                              // from the bottom on phones, centred from 700 px
const toast = useToast(); toast({ text, undo?: () => void | Promise<void>, tone?: 'plain' | 'problem' });
<Page title back={href} actions={…} pink>…</Page>
<Nav />                                                          // Cakes, Pantry, Menu
```

- [ ] **Step 1: Install**

```bash
npm i -E idb-keyval@6.3.0 wouter@3.13.0 @tanstack/react-query@5.108.9 @tanstack/react-query-persist-client@5.108.9 @tanstack/query-async-storage-persister@5.108.9 lucide-react@1.95.0 @fontsource/dm-serif-display@5.3.1 @fontsource-variable/figtree@5.3.1 @fontsource-variable/fraunces@5.3.2 @fontsource/ibm-plex-mono@5.3.2 @fontsource/allura@5.3.1
npm i -E -D vite-plugin-pwa@2.0.0 workbox-window@7.4.1 @playwright/test@1.66.1 @axe-core/playwright@4.14.1
npx playwright install chromium
```

Add scripts `"test:e2e": "playwright test"`, and `tests/data` to the unit project in `vite.config.ts` (`tests/{domain,import,data}/**/*.test.ts`). Add `test-results` and `playwright-report` to `.gitignore`. In `vercel.json` add `"rewrites": [{ "source": "/(.*)", "destination": "/index.html" }]`, so that opening `/pantry` directly works.

- [ ] **Step 2: Tokens**

`src/ui/tokens.css`:

```css
:root {
  --page: #ffffff;
  --pink: #ffe6ec;        /* headers and the selected tab */
  --pale: #fff2f5;        /* fills */
  --line: #f3dfe4;
  --cost: #ffb3c4;        /* the cost part of the price bar */
  --text: #3a0f22;
  --muted: #704a59;
  --accent: #b5174b;      /* buttons and links */
  --on-accent: #ffffff;
  --keep: #2a6b3a;
  --lose: #963403;        /* losses and errors */

  --title: 'DM Serif Display', Georgia, serif;
  --body: 'Figtree Variable', system-ui, sans-serif;

  --radius: 18px;
  --radius-small: 12px;
  --gutter: 20px;
  --tap: 44px;
  --button: 52px;
}
```

`base.css` sets the body to `var(--body)` 17px/1.4 on `var(--page)` in `var(--text)`, tabular numbers, visible 3 px focus outlines in `var(--accent)`, `touch-action: manipulation`, and turns motion off under `prefers-reduced-motion`. No other file may contain a colour value.

- [ ] **Step 3: Browser test set-up**

`playwright.config.ts` reads the local address and keys from `npx supabase status -o env` (stop with "Local Supabase is not running. Start it with: npx supabase start" if that fails, and refuse any address that isn't 127.0.0.1 or localhost). It builds the app with them as `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`, and serves it with `vite preview --port 5174 --strictPort`. Three projects: `phone` (390×844, touch), `small` (360×740, touch), `computer` (1280×800). One worker.

`tests/e2e/session.ts` exports a Playwright `test` with a fixture `her: { page, client, account }`: a new member account made like `newAccount` in `tests/db/accounts.ts`, whose session is put into the page's `localStorage` under supabase-js's own key before the app loads. It also exports `seed(client, 'sample')`, which moves `SAMPLE` in with `moveToAccount`. Move the parts both test kinds need into `tests/helpers/accounts.ts`.

- [ ] **Step 4: Write the failing test**

`tests/e2e/shell.spec.ts` checks, in all three sizes:
1. Signed out: heading "Fofa" and a "Sign in with Google" button. No navigation. When Google or Supabase sends her back with an `error` in the address: "Couldn’t sign you in. Try again.", and the error is removed from the address.
2. Signed in: the navigation has Cakes, Pantry and Menu; the current one has `aria-current="page"`; each opens its address and shows its heading; the browser's back button returns.
3. `/pantry` opened directly shows Pantry. An unknown address shows "This page doesn’t exist." with a link to Cakes.
4. `document.documentElement.scrollWidth <= innerWidth` on every page.
5. axe finds no violations on every page (`wcag2a`, `wcag2aa`).

- [ ] **Step 5: Build the parts and the shell**

- Button: 52 px, fully rounded, 17 px semibold. `busy` disables it and replaces its text. `quiet` is 44 px without a fill.
- NumberField: `inputmode="decimal"`; shows `inputText(value)` until she types; reports `parseNumber`; text that isn't a number gives `onChange(null, false)`. `big` is the 72 px price field with a 36 px number.
- Sheet: a `<dialog>` opened with `showModal()`. Escape, the close button, a tap outside and the back button all close it. Focus returns to what opened it.
- Toast: one at a time, above the navigation, `role="status"` (`role="alert"` for problems). It stays 6 s, or 10 s with Undo, and pauses while focused or touched.
- Nav: at the bottom on phones with `env(safe-area-inset-bottom)`; from 1024 px a 200 px column on the left. Icons: `CakeSlice`, `Milk`, `Smartphone`, in a pink pill when selected.
- Page: a pink header with the title in DM Serif Display (42 px for main pages, 32 px for a cake). Settings opens from an icon button at the top right of the three main pages.

- [ ] **Step 6: Run everything and commit**

Run: `npm run build && npm test && npm run test:e2e`
Expected: PASS.

```bash
git add -A src tests package.json package-lock.json vite.config.ts tsconfig.json vercel.json playwright.config.ts .gitignore
git commit -m "Add the new look, shared parts and navigation"
```

---

### Task 2: Data on the device

**Files:**
- Create: `src/domain/recipe.ts`, `src/domain/search.ts`, `src/data/account.ts`, `src/data/drafts.ts`, `src/data/changes.ts`, `src/data/store.tsx`
- Modify: `src/domain/format.ts`, `src/app/App.tsx`
- Test: `tests/domain/recipe.test.ts`, `tests/domain/search.test.ts`, `tests/data/account.test.ts`, `tests/db/changes.test.ts`, `tests/e2e/offline.spec.ts`

**Interfaces, produced:** everything exported below, and from `store.tsx`:

```ts
useWorkspace(): Workspace & { costOf(cake: CostInput): CakeCost; ingredient(id: string): Ingredient | undefined };
useAccount(): { account: Account; canSave: boolean };   // canSave is false when offline
useSave(): {                                            // each one refreshes the workspace afterwards
  cake(cake: Cake): Promise<SaveResult>;
  ingredient(item: Ingredient): Promise<void>;
  settings(settings: Settings): Promise<void>;
  remove(kind: Kind, id: string): Promise<void>;
  restore(kind: Kind, id: string): Promise<void>;
};
explain(problem: unknown): string;                      // the text for a failed save
```

- [ ] **Step 1: Write the failing tests**

`tests/domain/recipe.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { canSave, checkCake, copyName, duplicateCake, newCake, roundAmount, sameCake, scaleLines, tinFactor } from '../../src/domain/recipe';
import { DEFAULT_SETTINGS, type Ingredient } from '../../src/domain/types';

const flour: Ingredient = {
  id: 'flour', legacyId: null, name: 'Flour', price: 2, amount: 1, unit: 'kg', note: '', checkedOn: null, deletedAt: null,
};
const salt: Ingredient = { ...flour, id: 'salt', name: 'Salt', amount: null, unit: 'g' };
const lookup = (id: string) => [flour, salt].find((item) => item.id === id);
const cake = {
  ...newCake('c1', DEFAULT_SETTINGS), name: 'Lemon cake', version: 3, onMenu: true, legacyId: 'old',
  lines: [{ ingredientId: 'flour', amount: 600, unit: 'g' as const }],
};

describe('new cakes and copies', () => {
  it('starts with her usual costs, off the menu and unsaved', () => {
    expect(newCake('x', { ...DEFAULT_SETTINGS, box: 2 })).toMatchObject({ id: 'x', box: 2, markup: 60, onMenu: false, version: 0, lines: [] });
  });
  it('names copies like the old app', () => {
    expect(copyName('Lemon cake', [])).toBe('Lemon cake (copy)');
    expect(copyName('Lemon cake (copy)', ['Lemon cake (copy)'])).toBe('Lemon cake (copy 2)');
  });
  it('makes a copy a new cake', () => {
    expect(duplicateCake(cake, 'c2', [cake.name])).toMatchObject({ id: 'c2', legacyId: null, version: 0, onMenu: false, name: 'Lemon cake (copy)' });
  });
});

describe('scaling', () => {
  it('scales by tin area and rounds to kitchen amounts', () => {
    const lines = [
      { ingredientId: 'a', amount: 600, unit: 'g' as const }, { ingredientId: 'b', amount: 3, unit: 'piece' as const },
      { ingredientId: 'c', amount: 0.25, unit: 'L' as const }, { ingredientId: 'd', amount: null, unit: 'g' as const },
    ];
    expect(scaleLines(lines, tinFactor(18, 22)).map((line) => line.amount)).toEqual([896, 4.5, 0.373, null]);
  });
  it('never rounds an amount to nothing', () => {
    expect(roundAmount(0.02, 'g')).toBe(0.02);
  });
});

describe('checkCake', () => {
  it('accepts a complete cake', () => expect(canSave(checkCake(cake, lookup))).toBe(true));
  it('names every gap', () => {
    const errors = checkCake({ ...cake, name: ' ', lines: [
      { ingredientId: null, amount: 1, unit: 'g' }, { ingredientId: 'flour', amount: 1, unit: 'ml' },
      { ingredientId: 'salt', amount: 1, unit: 'g' }, { ingredientId: 'flour', amount: null, unit: 'g' },
    ] }, lookup);
    expect(errors).toEqual({ name: 'Enter a cake name.', rows: {
      0: 'Choose an ingredient.', 1: 'Use the same kind of unit as in the pantry (kg).',
      2: 'Enter the package amount of Salt in the pantry.', 3: 'Enter an amount above 0.',
    } });
    expect(canSave(errors)).toBe(false);
    expect(checkCake({ ...cake, lines: [] }, lookup).lines).toBe('Add at least one ingredient.');
  });
});

describe('sameCake', () => {
  it('ignores version and old id, and nothing else', () => {
    expect(sameCake(cake, { ...cake, version: 9, legacyId: null })).toBe(true);
    expect(sameCake(cake, { ...cake, myPrice: 1 })).toBe(false);
    expect(sameCake(cake, { ...cake, lines: [{ ...cake.lines[0]!, amount: 601 }] })).toBe(false);
  });
});
```

`tests/domain/search.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { amountText, inputText, parseNumber, unitPriceText } from '../../src/domain/format';
import { canAddToPantry, searchByName } from '../../src/domain/search';
import type { Ingredient } from '../../src/domain/types';

const item = (name: string, deletedAt: string | null = null): Ingredient => ({
  id: name, legacyId: null, name, price: 1, amount: 1, unit: 'kg', note: '', checkedOn: null, deletedAt,
});
const pantry = [item('Rice flour'), item('Flour T55'), item('Açúcar'), item('Cornflour'), item('Butter', '2026-12-01')];

describe('searchByName', () => {
  it('puts the best match first', () => {
    expect(searchByName(pantry, 'flo').map((found) => found.name)).toEqual(['Flour T55', 'Rice flour', 'Cornflour']);
  });
  it('ignores accents and capitals', () => expect(searchByName(pantry, 'ACUC')[0]!.name).toBe('Açúcar'));
  it('finds everything for an empty query', () => expect(searchByName(pantry, ' ')).toHaveLength(5));
});

describe('canAddToPantry', () => {
  it('offers new names only', () => {
    expect(canAddToPantry(pantry, 'flour')).toBe(true);
    expect(canAddToPantry(pantry, 'açucar')).toBe(false);
    expect(canAddToPantry(pantry, 'butter')).toBe(true); // deleted, so it isn't in the pantry
    expect(canAddToPantry(pantry, '  ')).toBe(false);
  });
});

describe('texts', () => {
  const nbsp = (text: string | null) => text?.replace(/\s/g, ' ');
  it('shows prices per kg, litre or piece', () => {
    expect(nbsp(unitPriceText({ price: 3.19, amount: 300, unit: 'g' }))).toBe('10,63 €/kg');
    expect(nbsp(unitPriceText({ price: 2.19, amount: 500, unit: 'ml' }))).toBe('4,38 €/L');
    expect(nbsp(unitPriceText({ price: 2.39, amount: 12, unit: 'piece' }))).toBe('0,20 €/pc');
    expect(unitPriceText({ price: 2.39, amount: null, unit: 'g' })).toBeNull();
  });
  it('keeps amounts readable', () => {
    expect(amountText(149.38271604938272, 'g')).toBe('149,383 g');
    expect(inputText(149.38271604938272)).toBe('149,383');
    expect(amountText(null, 'g')).toBe('No amount');
  });
  it('refuses numbers too large to store', () => expect(parseNumber('9'.repeat(400))).toBeNull());
});
```

`tests/data/account.test.ts`:

```ts
import { AuthRetryableFetchError, type Session, type SupabaseClient } from '@supabase/supabase-js';
import { beforeEach, expect, it, vi } from 'vitest';
import { forget, remember, whoIsHere } from '../../src/data/account';

const account = { id: 'u1', email: 'her@example.com' };
const session = { user: account } as unknown as Session;
const client = (answer: object) => ({ auth: { getSession: async () => answer } }) as unknown as SupabaseClient;
const noConnection = client({ data: { session: null }, error: new AuthRetryableFetchError('Failed to fetch', 0) });
const signedOut = client({ data: { session: null }, error: null });

beforeEach(() => {
  const values = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  });
});

it('uses a session when there is one', async () => {
  expect(await whoIsHere(noConnection, session)).toEqual({ kind: 'signed-in', account });
});
it('opens her saved data when there is no connection', async () => {
  remember(account);
  expect(await whoIsHere(noConnection, null)).toEqual({ kind: 'offline', account });
});
it('asks to sign in when the session is really gone', async () => {
  remember(account);
  expect(await whoIsHere(signedOut, null)).toEqual({ kind: 'signed-out' });
});
it('shows nothing offline on a device that never loaded her data', async () => {
  expect(await whoIsHere(noConnection, null)).toEqual({ kind: 'signed-out' });
  remember(account);
  forget();
  expect(await whoIsHere(noConnection, null)).toEqual({ kind: 'signed-out' });
});
it('survives a damaged note on the device', async () => {
  localStorage.setItem('fofa-account', '{oops');
  expect(await whoIsHere(noConnection, null)).toEqual({ kind: 'signed-out' });
});
```

`tests/db/changes.test.ts`:

```ts
import { randomUUID } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { beforeAll, describe, expect, it } from 'vitest';
import { deletedCakes, remove, restore, saveIngredient, saveSettings, trySave } from '../../src/data/changes';
import { loadWorkspace } from '../../src/data/workspace';
import { newCake } from '../../src/domain/recipe';
import { DEFAULT_SETTINGS, type Cake, type Ingredient } from '../../src/domain/types';
import { direct, newAccount } from './accounts';

const flour: Ingredient = {
  id: randomUUID(), legacyId: null, name: ' Flour ', price: 0.89, amount: 1, unit: 'kg', note: '', checkedOn: '2026-12-22', deletedAt: null,
};

describe('changes', () => {
  let client: SupabaseClient;
  let cake: Cake;

  beforeAll(async () => {
    client = await newAccount({ member: true });
    await saveIngredient(client, flour);
    cake = { ...newCake(randomUUID(), DEFAULT_SETTINGS), name: 'Lemon cake', lines: [{ ingredientId: flour.id, amount: 500, unit: 'g' }] };
  });

  it('adds and changes an ingredient, keeping its old id', async () => {
    await direct("update public.ingredients set legacy_id = 'i-flour' where id = $1", [flour.id]);
    await saveIngredient(client, { ...flour, price: 0.99 });
    const { ingredients } = await loadWorkspace(client);
    expect(ingredients).toEqual([{ ...flour, name: 'Flour', price: 0.99, legacyId: 'i-flour' }]);
  });

  it('saves settings again and again in one row', async () => {
    await saveSettings(client, { ...DEFAULT_SETTINGS, hourlyRate: 13.5 });
    await saveSettings(client, { ...DEFAULT_SETTINGS, hourlyRate: 14, menuTitle: 'Cakes' });
    expect((await loadWorkspace(client)).settings).toEqual({ ...DEFAULT_SETTINGS, hourlyRate: 14, menuTitle: 'Cakes' });
  });

  it('treats a retry after a lost reply as saved', async () => {
    expect(await trySave(client, cake)).toEqual({ kind: 'saved', version: 1 });
    expect(await trySave(client, cake)).toEqual({ kind: 'saved', version: 1 });
  });

  it('shows the other version when the cake was changed elsewhere', async () => {
    await trySave(client, { ...cake, version: 1, myPrice: 50 });
    const mine = { ...cake, version: 1, myPrice: 48 };
    const result = await trySave(client, mine);
    expect(result).toMatchObject({ kind: 'changed-elsewhere', theirs: { version: 2, myPrice: 50 } });
    expect(await trySave(client, { ...mine, version: 2 })).toEqual({ kind: 'saved', version: 3 });
  });

  it('hides, lists and restores a cake', async () => {
    await remove(client, 'cakes', cake.id);
    expect((await loadWorkspace(client)).cakes).toEqual([]);
    expect(await deletedCakes(client)).toMatchObject([{ id: cake.id, name: 'Lemon cake' }]);
    expect(await deletedCakes(client, new Date(Date.now() + 31 * 86_400_000))).toEqual([]);
    expect(await trySave(client, { ...cake, name: 'Mine', version: 4 })).toEqual({ kind: 'changed-elsewhere', theirs: null });
    await restore(client, 'cakes', cake.id);
    expect((await loadWorkspace(client)).cakes[0]).toMatchObject({ name: 'Lemon cake', lines: cake.lines });
  });

  it('keeps a deleted ingredient for the cakes that use it', async () => {
    await remove(client, 'ingredients', flour.id);
    const workspace = await loadWorkspace(client);
    expect(workspace.ingredients[0]!.deletedAt).not.toBeNull();
    expect(workspace.cakes[0]!.lines[0]!.ingredientId).toBe(flour.id);
  });

  it('fails loudly when nothing was changed', async () => {
    await expect(remove(client, 'cakes', randomUUID())).rejects.toThrow('No row in cakes was changed.');
  });
});
```

Also add the cases that phase 1's review asked for to `tests/domain/cost.test.ts`: a missing package amount, amounts of zero and below, litres against millilitres, and a cake mixing good and blocked rows.

- [ ] **Step 2: See them fail**, because the modules don't exist: `npm test`, then with a local Supabase running `npm run test:db`.

- [ ] **Step 3: Write the logic**

`src/domain/recipe.ts`:

```ts
import type { IngredientLookup } from './cost';
import type { Cake, CakeLine, Settings, Unit } from './types';
import { compatible } from './units';

/** A cake that has never been saved, with her usual costs filled in. */
export function newCake(id: string, settings: Settings): Cake {
  return {
    id, legacyId: null, name: '', type: 'cake', tinCm: 18, description: '', weightLabel: '',
    onMenu: false, box: settings.box, energy: settings.energy, delivery: settings.delivery,
    labourHours: 2, markup: settings.markup, myPrice: null, version: 0, lines: [],
  };
}

/** "Lemon cake" -> "Lemon cake (copy)", then "(copy 2)" and so on. */
export function copyName(name: string, taken: readonly string[]): string {
  const base = name.replace(/\s+\(copy(?:\s+\d+)?\)$/i, '');
  let candidate = `${base} (copy)`;
  for (let n = 2; taken.includes(candidate); n += 1) candidate = `${base} (copy ${n})`;
  return candidate;
}

export function duplicateCake(cake: Cake, id: string, taken: readonly string[]): Cake {
  return { ...cake, id, legacyId: null, name: copyName(cake.name, taken), onMenu: false, version: 0 };
}

/** Rounds to what a kitchen scale shows, but never rounds a real amount to nothing. */
export function roundAmount(value: number, unit: Unit): number {
  let digits = 1;
  if (unit === 'kg' || unit === 'L') digits = 3;
  else if (unit !== 'piece' && value >= 10) digits = 0;
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor || value;
}

/** Tins scale by area: 18 cm to 22 cm needs about 1.49 times as much. */
export function tinFactor(fromCm: number, toCm: number): number {
  return (toCm * toCm) / (fromCm * fromCm);
}

export function scaleLines(lines: readonly CakeLine[], factor: number): CakeLine[] {
  return lines.map((line) => ({
    ...line,
    amount: line.amount === null ? null : roundAmount(line.amount * factor, line.unit),
  }));
}

export interface CakeErrors {
  name?: string;
  /** Shown when there are no rows at all. */
  lines?: string;
  /** Row number -> what to fix. */
  rows: Record<number, string>;
}

/** What stops this cake from being saved. */
export function checkCake(cake: Cake, lookup: IngredientLookup): CakeErrors {
  const errors: CakeErrors = { rows: {} };
  if (cake.name.trim() === '') errors.name = 'Enter a cake name.';
  if (cake.lines.length === 0) errors.lines = 'Add at least one ingredient.';
  cake.lines.forEach((line, index) => {
    const ingredient = line.ingredientId === null ? undefined : lookup(line.ingredientId);
    if (!ingredient) errors.rows[index] = 'Choose an ingredient.';
    else if (!compatible(line.unit, ingredient.unit)) errors.rows[index] = `Use the same kind of unit as in the pantry (${ingredient.unit}).`;
    else if (ingredient.amount === null) errors.rows[index] = `Enter the package amount of ${ingredient.name} in the pantry.`;
    else if (line.amount === null || !(line.amount > 0)) errors.rows[index] = 'Enter an amount above 0.';
  });
  return errors;
}

export function canSave(errors: CakeErrors): boolean {
  return !errors.name && !errors.lines && Object.keys(errors.rows).length === 0;
}

/** Everything she can edit is equal. Ignores the version and the old id. */
export function sameCake(a: Cake, b: Cake): boolean {
  const content = ({ version: _version, legacyId: _legacyId, ...rest }: Cake) => rest;
  const x = content(a);
  const y = content(b);
  return (Object.keys(x) as (keyof typeof x)[]).every((key) =>
    key === 'lines' ? sameLines(a.lines, b.lines) : x[key] === y[key]);
}

function sameLines(a: readonly CakeLine[], b: readonly CakeLine[]): boolean {
  return a.length === b.length && a.every((line, index) => {
    const other = b[index]!;
    return line.ingredientId === other.ingredientId && line.amount === other.amount && line.unit === other.unit;
  });
}
```

`src/domain/search.ts`:

```ts
import type { Ingredient } from './types';

/** Lower case without accents, so "acucar" finds "Açúcar". */
export function plain(text: string): string {
  return text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim();
}

/** 0 = name starts with it, 1 = a word starts with it, 2 = found inside, null = no match. */
function rank(name: string, query: string): number | null {
  const text = plain(name);
  if (text.startsWith(query)) return 0;
  if (text.split(/[^\p{L}\p{N}]+/u).some((word) => word.startsWith(query))) return 1;
  return text.includes(query) ? 2 : null;
}

/** Best matches first. An empty query finds everything. */
export function searchByName<T extends { name: string }>(items: readonly T[], query: string): T[] {
  const wanted = plain(query);
  return items
    .map((item) => ({ item, rank: rank(item.name, wanted) }))
    .filter((entry): entry is { item: T; rank: number } => entry.rank !== null)
    .sort((a, b) => a.rank - b.rank || a.item.name.localeCompare(b.item.name, 'pt'))
    .map((entry) => entry.item);
}

export function inPantry(items: readonly Ingredient[]): Ingredient[] {
  return items.filter((item) => item.deletedAt === null);
}

/** Offer "Add … to the pantry" unless that exact name is already there. */
export function canAddToPantry(items: readonly Ingredient[], query: string): boolean {
  const wanted = plain(query);
  return wanted !== '' && !inPantry(items).some((item) => plain(item.name) === wanted);
}
```

`src/domain/format.ts`:

```ts
import { unitCost } from './cost';
import type { Ingredient, Unit } from './types';

const euros = new Intl.NumberFormat('pt-PT', { style: 'currency', currency: 'EUR' });
const decimals = new Intl.NumberFormat('pt-PT', { maximumFractionDigits: 3, useGrouping: false });

/** 12.5 -> "12,50 €" */
export function eur(value: number): string {
  return euros.format(value);
}

/** 1500 -> "1500", 2.5 -> "2,5". For reading, not for editing. */
export function numberText(value: number): string {
  return decimals.format(value);
}

export function unitText(unit: Unit): string {
  return unit === 'piece' ? 'pc' : unit;
}

/** "600 g", or "No amount" */
export function amountText(amount: number | null, unit: Unit): string {
  return amount === null ? 'No amount' : `${numberText(amount)} ${unitText(unit)}`;
}

/** Per kg, litre or piece: "0,89 €/kg". Null when it can't be worked out. */
export function unitPriceText(item: Pick<Ingredient, 'price' | 'amount' | 'unit'>): string | null {
  const perBase = unitCost(item);
  if (perBase === null) return null;
  if (item.unit === 'piece') return `${eur(perBase)}/pc`;
  return `${eur(perBase * 1000)}/${item.unit === 'g' || item.unit === 'kg' ? 'kg' : 'L'}`;
}

/** For an input field. At most 3 decimals; the exact value stays until she types. */
export function inputText(value: number | null): string {
  return value === null ? '' : numberText(value);
}

/** Accepts "1,5", "1.5" and " 2 ". Null when there is no number. */
export function parseNumber(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value !== 'string') return null;
  const text = value.replace(/\s/g, '').replace(',', '.');
  if (!/^-?(\d+\.?\d*|\.\d+)$/.test(text)) return null;
  const number = Number.parseFloat(text);
  return Number.isFinite(number) ? number : null;
}
```

`src/data/account.ts`:

```ts
import { isAuthRetryableFetchError, type Session, type SupabaseClient } from '@supabase/supabase-js';

export interface Account {
  id: string;
  email: string;
}

export type Who =
  | { kind: 'signed-in'; account: Account }
  /** No connection, but this device already holds her data. Read only. */
  | { kind: 'offline'; account: Account }
  | { kind: 'signed-out' };

const REMEMBERED = 'fofa-account';

export function remember(account: Account): void {
  localStorage.setItem(REMEMBERED, JSON.stringify(account));
}

export function forget(): void {
  localStorage.removeItem(REMEMBERED);
}

function remembered(): Account | null {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(REMEMBERED) ?? 'null');
    return typeof value === 'object' && value !== null && 'id' in value && 'email' in value
      ? { id: String(value.id), email: String(value.email) }
      : null;
  } catch {
    return null;
  }
}

/**
 * Without a connection, supabase-js reports an expired session as no session at
 * all. Asking again returns the reason, so she sees her cakes, not a sign-in page.
 */
export async function whoIsHere(client: SupabaseClient, session: Session | null): Promise<Who> {
  if (session) return { kind: 'signed-in', account: { id: session.user.id, email: session.user.email ?? '' } };
  const account = remembered();
  if (!account) return { kind: 'signed-out' };
  const { data, error } = await client.auth.getSession();
  if (data.session) return whoIsHere(client, data.session);
  return error && isAuthRetryableFetchError(error) ? { kind: 'offline', account } : { kind: 'signed-out' };
}
```

`src/data/drafts.ts`:

```ts
import { createStore, del, entries, get, set } from 'idb-keyval';
import type { Cake } from '../domain/types';

/** An unsaved edit. `cake.version` is the version she started from; 0 is a new cake. */
export interface Draft {
  cake: Cake;
  changedAt: string;
}

const store = createStore('fofa-drafts', 'drafts');
const key = (accountId: string, cakeId: string) => `${accountId}/${cakeId}`;

export function keepDraft(accountId: string, cake: Cake): Promise<void> {
  return set(key(accountId, cake.id), { cake, changedAt: new Date().toISOString() } satisfies Draft, store);
}

export function findDraft(accountId: string, cakeId: string): Promise<Draft | undefined> {
  return get<Draft>(key(accountId, cakeId), store);
}

export function dropDraft(accountId: string, cakeId: string): Promise<void> {
  return del(key(accountId, cakeId), store);
}

/** Newest first. */
export async function allDrafts(accountId: string): Promise<Draft[]> {
  const found = await entries<string, Draft>(store);
  return found
    .filter(([id]) => id.startsWith(`${accountId}/`))
    .map(([, draft]) => draft)
    .sort((a, b) => b.changedAt.localeCompare(a.changedAt));
}
```

`src/data/changes.ts`:

```ts
import type { SupabaseClient } from '@supabase/supabase-js';
import { sameCake } from '../domain/recipe';
import type { Cake, CakeType, Ingredient, Settings } from '../domain/types';
import { CakeChangedError, saveCake } from './saveCake';
import { loadWorkspace } from './workspace';

export type SaveResult =
  | { kind: 'saved'; version: number }
  /** `theirs` is null when the cake was deleted on the other device. */
  | { kind: 'changed-elsewhere'; theirs: Cake | null };

/**
 * Saves, and explains a refusal. When a save arrived but its reply got lost, a
 * retry is refused too; if what is stored is what she sent, that is a success.
 */
export async function trySave(client: SupabaseClient, cake: Cake): Promise<SaveResult> {
  try {
    return { kind: 'saved', version: await saveCake(client, cake) };
  } catch (problem) {
    if (!(problem instanceof CakeChangedError)) throw problem;
    const theirs = (await loadWorkspace(client)).cakes.find((item) => item.id === cake.id) ?? null;
    return theirs && sameCake(theirs, cake)
      ? { kind: 'saved', version: theirs.version }
      : { kind: 'changed-elsewhere', theirs };
  }
}

export async function saveIngredient(client: SupabaseClient, item: Ingredient): Promise<void> {
  const { error } = await client.from('ingredients').upsert({
    id: item.id, name: item.name.trim(), price: item.price, amount: item.amount,
    unit: item.unit, note: item.note.trim(), checked_on: item.checkedOn,
  });
  if (error) throw error;
}

export async function saveSettings(client: SupabaseClient, settings: Settings): Promise<void> {
  const { error } = await client.from('settings').upsert({
    hourly_rate: settings.hourlyRate, box: settings.box, energy: settings.energy,
    delivery: settings.delivery, markup: settings.markup, menu_title: settings.menuTitle,
  }, { onConflict: 'user_id' });
  if (error) throw error;
}

export type Kind = 'cakes' | 'ingredients';

/** Hides the row. Nothing is ever erased. */
export function remove(client: SupabaseClient, kind: Kind, id: string): Promise<void> {
  return mark(client, kind, id, new Date().toISOString());
}

export function restore(client: SupabaseClient, kind: Kind, id: string): Promise<void> {
  return mark(client, kind, id, null);
}

async function mark(client: SupabaseClient, kind: Kind, id: string, deletedAt: string | null): Promise<void> {
  const { data, error } = await client.from(kind).update({ deleted_at: deletedAt }).eq('id', id).select('id');
  if (error) throw error;
  if (data.length !== 1) throw new Error(`No row in ${kind} was changed.`);
}

export interface DeletedCake {
  id: string;
  name: string;
  type: CakeType;
  deletedAt: string;
}

/** Cakes deleted in the last 30 days, newest first. Deleted ingredients are in the workspace. */
export async function deletedCakes(client: SupabaseClient, now = new Date()): Promise<DeletedCake[]> {
  const since = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000).toISOString();
  const { data, error } = await client.from('cakes').select('id, name, type, deleted_at')
    .gte('deleted_at', since).order('deleted_at', { ascending: false })
    .returns<{ id: string; name: string; type: CakeType; deleted_at: string }[]>();
  if (error) throw error;
  return data.map((row) => ({ id: row.id, name: row.name, type: row.type, deletedAt: row.deleted_at }));
}
```

- [ ] **Step 4: Run them**: `npm test && npm run test:db && npm run typecheck`. Expected: PASS.

- [ ] **Step 5: Write the failing offline test**

`tests/e2e/offline.spec.ts`:
1. Load the sample data, wait for "Basque cheesecake", go offline (`context.setOffline(true)`), and reload `/pantry` inside the app by navigation: the pantry still shows, with the notice "You’re offline. You can look things up." and its saving controls disabled.
2. The same with the stored session's `expires_at` set to an hour ago: her cakes show, not the sign-in page.
3. Back online: the notice disappears without a reload, and saving works again.
4. After Sign out, IndexedDB and `localStorage` hold none of her cakes, and going offline shows the sign-in page.

(Reloading the page itself while offline is tested in task 9, once the app is installable.)

- [ ] **Step 6: Build the store**

- One query, key `['workspace', account.id]`, function `loadWorkspace`, `gcTime: Infinity`, refetched when the window gets focus and when the connection returns. The app never waits for the network when it has a cached copy.
- Persist it with `PersistQueryClientProvider` and `createAsyncStoragePersister` over idb-keyval, key `fofa-cache/<account id>`, `maxAge: Infinity`, `buster: '1'`. Raise the buster whenever the `Workspace` type changes.
- The gate in `App.tsx` runs `whoIsHere` for each auth change. Signed in: check `isMember` once per visit, show "This Fofa is private." if false, and call `remember` after the first successful load. Offline: show the cached copy with `canSave: false`. If there is no cached copy, show "Can’t reach Fofa right now." with "Try again".
- `canSave` is also false while `navigator.onLine` is false. When a load fails although the browser says it's online, keep showing the cached copy with "Can’t reach Fofa right now."
- Sign out: if `allDrafts` isn't empty, ask first in a sheet: "You have unsaved changes to Lemon cake. Sign out and lose them?" with "Sign out" and "Stay". Then delete the cache and drafts, call `forget`, and sign out.
- `explain`: with a database or API `code`, "Couldn’t save. Nothing was changed."; otherwise "Not saved yet. Check your connection and try again."

- [ ] **Step 7: Run everything and commit** with the message `Keep her data readable offline and her edits safe`.

---

#### The outbox: how a change is saved

Decided by the coordinator on 2026-12-22 after the review of 5ba826d. It replaces "on failure puts the stored value back" wherever the outcome of a save is unknown.

**The promise to her:** what she sees is either saved, or on its way and kept on this phone until it is. Nothing she changed ever disappears without a word.

##### Each change

1. It is written to an outbox in IndexedDB (own database, keyed by account), then shown on screen, then sent. If the phone refuses storage, it is still shown and sent, and the state says that it isn't kept.
2. Changes go out one at a time, in order, because a cake may need an ingredient that was added just before. Each request has a limit of 15 seconds, the reload inside `trySave` and `restore` included.
3. There are four outcomes:

| Outcome | What happens |
|---|---|
| Saved | Leaves the outbox; the confirmed copy takes the new value and version |
| Refused by the database or API (an error with a code) | Leaves the outbox; the stored value comes back; the caller gets the error; the workspace is refreshed |
| Changed elsewhere | Leaves the outbox; the caller gets `theirs`, and her own version stays available to it |
| Unknown (no answer, time limit, no connection, 5xx, 429) | **Stays in the outbox and on screen.** It is tried again when the connection returns, when the app comes to the front, and every 15 seconds while it is open |

4. The caller's promise settles as soon as the first try has an outcome. For "unknown" it resolves to `{ kind: 'waiting' }`; it doesn't reject. Later outcomes reach her through the shared state below.
5. A waiting change to the same row that hasn't been sent yet is replaced by a newer one, keeping the version it started from. One that was sent with an unknown outcome is tried again first; `trySave` recognises it when it did arrive.
6. **Versions are never predicted.** (Changed after the builder found that a guessed number can equal the other phone's version and overwrite it without a word.) The cake shown while a change is waiting keeps the version that change started from, plus `after`: the id of the waiting change. `after` exists only on this phone. It travels with copies and drafts, is ignored by `sameCake`, and is never sent.
   - The outbox database keeps the result of every finished change that a cake may still point to: its id and, when it was saved, the version the database returned. Results older than 60 days are removed.
   - Just before a cake is sent, its version is settled: if `after` names a saved change, use the version that change got. If that change is still waiting, wait for it. In every other case (refused, changed elsewhere, unknown id, no result kept) use the version the cake carries. That is the old one, so the database refuses it properly if anyone else saved in between.
   - The refusal is then handled like any other: `theirs` is compared with her changes first, so her own earlier change is not shown to her as someone else's.

##### After closing the app

On the next start the outbox is shown on top of the cached copy at once, and sent when the account is confirmed. Nobody is waiting for the answer then, so:
- refused: a problem message "Couldn’t save your change to Lemon cake.", and for a cake her version is kept as a draft;
- changed elsewhere: her version is kept as a draft, so the cake list shows "Unsaved changes" and nothing is lost.

##### What the screens get

`useSaveState(): { kind: 'idle' | 'saving' | 'waiting'; names: string[]; kept: boolean; tryNow(): void }`. The shell shows "Saving…" after 400 ms, and for `waiting` the notice "Not saved yet. Fofa keeps trying." with "Try now". `kept: false` adds "Keep Fofa open until it’s saved."

A failure that no caller handles must reach a shared message by itself, so a screen can't swallow it by accident.

##### Accounts and signing out

- Signing out asks when there are drafts **or** waiting changes, and names them. "Stay" keeps everything. "Sign out" discards them after she confirmed.
- The saver stops when its account goes away. Before each request it checks that the signed-in user is still the owner of the change. Nothing of one account is ever sent as another.
- `StoreProvider` sets its own `key`, and the account id is part of the query key.

##### Offline

New edits still need a connection (`canSave` is false while offline), as the spec says. The outbox is for changes that were on their way.

---

### Task 3: Cakes and pricing

**Files:**
- Create: `src/screens/Cakes/Cakes.tsx`, `src/screens/Cake/Cake.tsx`, `src/screens/Cake/PriceBar.tsx`, `src/ui/CakePicture.tsx`
- Test: `tests/e2e/cakes.spec.ts`

**Interfaces, consumed:** `useWorkspace`, `useSave`, `useAccount`, `trySave` results, the shared parts. **Produced:** `<Keep amount={number} />`, which writes "You keep 24,45 €" or "You lose 1,20 €".

**Cakes** (`/`). Title "Cakes" and an "Add cake" button. One row per cake: name (19 px), Keep, and the price (22 px bold) on the right. The whole row is a link. With more than eight cakes, a search field "Find a cake" above the list. A cake with problems says what is missing instead of price and Keep, from the first `LineProblem`: `no-amount` "Needs an amount", `no-ingredient` "Needs an ingredient", `no-price` "Needs a package amount in the pantry", `unit` "Needs its units checked". No cakes: "No cakes yet" and "Add your first cake to see what it costs and what to charge.", with the button, and the offer to move old data when the phone holds some.

**Cake** (`/cakes/:id`). The header has the name, "18 cm tin" when there is a size, and the cake picture in style A. Then:

1. "What will you charge?" with a big NumberField in €. It shows her price, or the suggested one rounded to cents.
2. "Suggested: 64,89 €" and a "Use this" button, shown only when she has set her own price. Otherwise "This is the suggested price."
3. The bar: "It costs you 40,55 €" and "You keep 24,45 €", with widths in proportion. For a loss the whole bar is the cost colour, and the text reads "You lose 1,20 €".
4. Rows: Ingredients, Box and energy, Delivery (only when above 0), "Your time, 2,5 h", and Total cost. Under them: "Your time is already counted in the costs."
5. "Edit recipe" and "Ticket" at the bottom of the screen. "More actions" is filled in by task 5.

The price saves when she leaves the field or presses Enter, and only if it changed. Empty means the suggested price. Zero, a negative number or text shows "Enter a price above 0 €." and doesn't save. After saving: toast "Price saved" with Undo, which puts the previous price back. If the cake was changed elsewhere: a sheet "This cake was changed on another device", showing both prices, with "Keep my version" (saves hers on top) and "Use the other version". An ingredient that was deleted is shown in the costs as usual.

- [ ] **Step 1: Write the failing tests** in `tests/e2e/cakes.spec.ts`, using the sample data:
  1. The list shows Basque cheesecake, `64,89 €` and `You keep 24,33 €`.
  2. The cake page shows the suggested price, `40,55 €` in costs, and `30,00 €` for "Your time, 2,5 h".
  3. Typing `65` and pressing Enter shows `You keep 24,45 €` and "Price saved"; the database holds 65; Undo makes it null again.
  4. `30` shows `You lose 10,55 €` on both screens. `0` and `abc` show the error, and the database is unchanged.
  5. "Use this" and an emptied field both return to the suggested price.
  6. A change made meanwhile through `client` opens the sheet; both choices end with the right price in the database.
  7. A cake with a missing amount says "Needs an amount" and shows no price.
  8. With nine cakes the search appears, and "limao" finds "Bolo de limão". With eight it isn't there.
  9. Offline, the price field is read-only.
- [ ] **Step 2: See them fail.** `npm run test:e2e -- cakes`
- [ ] **Step 3: Build both screens.**
- [ ] **Step 4: Compare with the canvas** at 390 px, side by side: header, spacing, sizes and colours. Then check 360 and 1280 px.
- [ ] **Step 5: Run everything and commit** with the message `Add the cake list and the price screen`.

**Checkpoint for the owner:** the first real screens exist. Push after their OK, so that they and Oksana can try them on the test link before the rest is built.

---

### Task 4: Enter and edit a recipe

**Files:**
- Create: `src/screens/EditCake/EditCake.tsx`, `IngredientSearch.tsx`, `RecipeRow.tsx`, `CakeCosts.tsx`, `useDraft.ts`, `src/screens/Pantry/IngredientForm.tsx`
- Test: `tests/e2e/edit-cake.spec.ts`

**Interfaces, consumed:** `newCake`, `checkCake`, `canSave`, `sameCake`, `searchByName`, `inPantry`, `canAddToPantry`, drafts, `useSave().cake`. **Produced:** `<IngredientForm start={Partial<Ingredient>} onSaved={(item: Ingredient) => void} onClose />`, reused by the pantry.

**Layout.** The top bar has Cancel (an X) and Save. Then name, type (Cheesecake, Cake, Dessert) and tin size. Then "Ingredients": one row each with the name, an amount button such as "600 g", and the cost. Under them the search field "Add an ingredient". Then "Costs for this cake" (box, energy, delivery, your hours, markup), closed by default, with a one-line summary such as "Box 1,50 € · 2,5 h · 60%". A bar at the bottom shows "Ingredients so far" and their cost.

**Fast entry.** Typing shows up to six matches with their unit price, best first, and `Add “flo” to the pantry` when that name is new. The arrow keys and Enter work, and Enter picks the first match. Picking adds a row and moves straight to its amount, with the pantry's unit chosen; Enter there returns to an empty search field. The goal in the spec: five ingredients without leaving the screen or touching anything but the search and amount fields.

**Changing a row.** Tapping the amount opens it for editing in place, with the unit beside it (only units of the same kind). A bin button removes the row, with Undo. A deleted ingredient stays, marked "Not in your pantry".

**New ingredient.** `IngredientForm` in a sheet: name (filled in from the search), "What did you pay?", package amount and unit, shop or brand, and last checked (today). It saves to the pantry, adds the row and moves to its amount.

**Saving and leaving.**
- Every change is kept with `keepDraft` after 400 ms without typing, and at once when the page is hidden.
- Save runs `checkCake`. Problems appear beside their fields and the first one gets the focus. Otherwise it saves, removes the draft and opens the cake, with the toast "Lemon cake saved".
- A failed save keeps everything, shows `explain(…)`, and the button reads "Try again".
- A cake changed elsewhere opens the same sheet as in task 3. If it was deleted elsewhere: "This cake was deleted on another device", with "Save it as a new cake" and "Discard my changes".
- Cancel leaves at once. With changes, the toast "Changes discarded" offers Undo, which reopens the editor with them. The back button keeps the draft without asking.
- If her sign-in ends during an edit, the draft stays. The sign-in page remembers the address in `sessionStorage`, and after signing in she is back in the same edit. (Google always returns to `/`, the only address Supabase allows, so the app moves on from there. It only follows addresses from the table above.)
- Opening a cake that has a draft asks first: "You have unsaved changes to Lemon cake" with "Continue" and "Discard". A cake with a draft shows "Unsaved changes" in the cake list; an unsaved new cake is listed first.

- [ ] **Step 1: Write the failing tests** in `tests/e2e/edit-cake.spec.ts`:
  1. A new cake with five sample ingredients, using only the keyboard after the name: the database holds five rows in order, with the right units, and the cake page opens.
  2. A new ingredient "Lemons" added from the search ends up in the pantry and in the recipe, without leaving `/cakes/new`.
  3. Saving an empty cake shows "Enter a cake name." and "Add at least one ingredient."; a row without an amount shows "Enter an amount above 0."; nothing is stored.
  4. Changing 600 g to 0,6 kg keeps the cost the same. Only g and kg are offered.
  5. Removing a row and Undo puts it back in the same place.
  6. Reloading in the middle of an edit offers "Continue", and everything is there; "Discard" opens the stored cake.
  7. Cancel and Undo bring the edit back. Cancel without changes shows no toast.
  8. Offline: Save is disabled and typing still works. Online again, it saves.
  9. A save whose reply is lost (let the request through, abort the answer) and is tried again ends as saved, with no conflict sheet.
  10. The conflict sheet: both choices, and the deleted-elsewhere case.
  11. A cake whose ingredient was deleted shows "Not in your pantry" and still saves.
  12. Signing out from under an open edit (clear the session through `client`) shows the sign-in page; a new session leads back to the same edit with nothing lost.
- [ ] **Step 2: See them fail.** Then build, compare with the canvas, run everything, and commit with the message `Add fast recipe entry with safe unsaved changes`.

---

### Task 5: Scale, duplicate, delete and restore

**Files:** Create `src/screens/Cake/CakeActions.tsx`, `src/screens/Cake/ScaleSheet.tsx`, `src/screens/Settings/Deleted.tsx`. Test: `tests/e2e/cake-actions.spec.ts`.

"More actions" on the cake page opens a sheet with Scale, Duplicate and Delete.

- **Scale:** "New tin size" when the cake has one, otherwise "Multiply every amount by". It shows each amount before and after ("600 g → 896 g"), and the new cost and suggested price. "Save as a new cake" is the main button, named like "Lemon cake (22 cm)"; "Change this cake" is the second. Changing this cake offers Undo, which restores the exact old amounts.
- **Duplicate:** makes a copy with `duplicateCake` and opens it for editing. It is stored only when she saves.
- **Delete:** hides the cake, returns to the list, and shows "Lemon cake deleted" with Undo.
- **Recently deleted** (`/settings/deleted`): cakes from `deletedCakes` and ingredients deleted in the last 30 days, newest first, each with "Restore". Empty: "Nothing was deleted in the last 30 days."

- [ ] **Step 1: Write the failing tests:** scaling 18 to 22 cm gives 896, 224, 4,5, 373 and 30 in the preview and in the database; Undo restores 600; a cake without a tin size scales by 1,5; a duplicate isn't stored before saving and is off the menu; delete, Undo, and restore from the list; a restored ingredient is back in the search.
- [ ] **Step 2: See them fail, build, run everything, and commit** with the message `Add scaling, copies and recently deleted`.

---

### Task 6: Pantry

**Files:** Create `src/screens/Pantry/Pantry.tsx`, `src/screens/Pantry/PriceChanges.tsx`; extend `IngredientForm.tsx`. Test: `tests/e2e/pantry.spec.ts`.

Title "Pantry", an "Add ingredient" button, and the search field "Find an ingredient". Each row has the name, "3,19 € for 300 g" with the shop, and the unit price on the right (`10,63 €/kg`), or "Needs a package amount". Tapping opens `IngredientForm`, with "Delete" at the bottom.

- After a price, amount or unit change, a sheet lists the cakes whose price changed: "Basque cheesecake 64,89 € → 66,10 €", and separately those with her own price: "You keep 24,45 € → 23,20 €". No cake affected: only the toast "Flour saved".
- Changing the unit to another kind (g to pieces) while cakes use the ingredient warns first: "2 cakes use this in g. Their amounts will need checking."
- Delete names the cakes that use it: "Used in Basque cheesecake. It keeps its last price there." with "Delete" and "Keep". Then a toast with Undo.
- Form errors: "Enter a name.", "Enter what you paid.", "Enter the package amount." A price of 0 is allowed.

- [ ] **Step 1: Write the failing tests:** add, edit and search with accents; the changes sheet shows the right before and after, checked against `costCake`; a cake with her own price is listed under "You keep"; the unit warning; delete with and without cakes, and Undo; the cake keeps its price after its ingredient is deleted; two ingredients with the same name are allowed but shown with their shop.
- [ ] **Step 2: See them fail, build, run everything, and commit** with the message `Add the pantry`.

---

### Task 7: Poster and ticket drawing

**Files:** Create `src/artwork/poster.ts`, `src/artwork/ticket.ts`, `src/artwork/canvas.ts` (shared random numbers and text wrapping), `src/artwork/images/{seal,heart}.png`. Test: `tests/domain/poster.test.ts`, `tests/e2e/artwork.spec.ts`.

**Interfaces, produced:**

```ts
interface PosterItem { id: string; name: string; type: CakeType; weightLabel: string; price: string; description: string }
packSlides(items: PosterItem[]): Slide[];
drawPoster(items: PosterItem[]): Promise<HTMLCanvasElement[]>;   // 1080 × 1920 each
interface TicketContent { name: string; tin: string | null; weight: string; description: string; date: string; price: string }
drawTicket(content: TicketContent): Promise<HTMLCanvasElement>;
fileName(kind: 'menu' | 'ticket', text: string, index?: number): string;
```

- **Poster:** port `legacy/js/menu.js` function by function and keep every number. Section headings stay Cheesecakes, Cakes and Desserts, at most five cakes a slide. Get the two images by decoding the `data:` URLs in `legacy/js/menu-assets.js`. The fonts now come from Fontsource; load all sizes with `document.fonts.load` before drawing.
- **Ticket:** port the paper, torn edge, speckle, pink stripe, fonts and footer from `legacy/js/ticket.js`. **It must not show any cost, profit, margin, suggested price or ingredient share**, because she sends it to customers. Content from top to bottom: tin size and date, name, a line, weight and description when there are any, "Price" and the price, the footer. Fraunces is now called `Fraunces Variable`.

- [ ] **Step 1: Write the failing tests.**
  - `poster.test.ts`: `packSlides` gives the same slides as the old code, run from `legacy/js/menu.js` like `loadLegacyApp` does, for 0, 1, 5, 6 and 12 cakes in mixed types.
  - `artwork.spec.ts`: draw the same menu with the old scripts and the new module in one page. Same size, and fewer than 0,5 % of pixels differ by more than 16 in any channel. The poster has no missing-font fallback: `document.fonts.check` is true for each font used.
  - The ticket: record every text passed to `fillText` and check that none contains the total cost, the profit, the margin, "Labour", "Ingredients", "Calculated" or an ingredient name, for a cake with and without her own price.
- [ ] **Step 2: See them fail, port, run everything, and commit** with the message `Bring over the posters, and tickets without her costs`.

---

### Task 8: Menu, tickets and settings

**Files:** Create `src/screens/Menu/Menu.tsx`, `src/screens/Menu/MenuDetails.tsx`, `src/ui/PictureSheet.tsx`, `src/screens/Settings/Settings.tsx`, `src/import/backup.ts`; move `MoveData`. Test: `tests/import/backup.test.ts`, `tests/e2e/menu.spec.ts`, `tests/e2e/settings.spec.ts`.

**Menu.** Title "Menu", "2 of 5 cakes on the menu", and "Make posters". Each cake has a switch, its price, and the weight and description, which open for editing in a sheet (weight up to 40 characters, description up to 160, with a count). Switches save at once. "Make posters" with nothing chosen: "Choose at least one cake."

**PictureSheet**, for posters and tickets: shows the pictures, with "Share" (only when `navigator.canShare` accepts files) and "Save picture". Several posters scroll sideways, with "1 of 2". If drawing fails: "Couldn’t draw the picture. Close this and try again."

**Ticket** on the cake page opens it. A cake with problems can't make a ticket: "Finish the recipe first."

**Settings.** "Your usual costs" (hourly rate, box, energy, delivery, markup) with "Used for new cakes. Your hourly rate changes the cost of every cake." and Save; a rate change shows the same list of changed prices as the pantry. Then "Your data": Recently deleted, "Save a copy" (the export), and "Move old data". Then "Signed in as …" and Sign out. There is no "Reset all data".

- **Save a copy** downloads `fofa-2026-12-22.json` from `toBackup`.

`src/import/backup.ts`:

```ts
import type { Workspace } from '../data/workspace';

/**
 * Her own copy of everything, in the old app's format, so `parseLegacy` can read
 * it back into an empty account. Deleted ingredients are kept only when a cake
 * still uses them, because its price depends on them.
 */
export function toBackup(workspace: Workspace, exportedAt: string): string {
  const used = new Set(workspace.cakes.flatMap((cake) => cake.lines.map((line) => line.ingredientId)));
  const kept = workspace.ingredients.filter((item) => item.deletedAt === null || used.has(item.id));
  const idOf = new Map(kept.map((item) => [item.id, item.legacyId ?? item.id]));
  const { settings } = workspace;

  return JSON.stringify({
    app: 'Fofa', version: 2, exportedAt, settings,
    ingredients: kept.map((item) => ({
      id: idOf.get(item.id), name: item.name, price: item.price, amount: item.amount,
      unit: item.unit, note: item.note, checked: item.checkedOn ?? '',
    })),
    recipes: workspace.cakes.map((cake) => ({
      id: cake.legacyId ?? cake.id, name: cake.name, type: cake.type,
      tinCm: cake.tinCm ?? 0, // the reader treats a missing size as 18 cm
      description: cake.description, weightLabel: cake.weightLabel, menuVisible: cake.onMenu,
      box: cake.box, energy: cake.energy, delivery: cake.delivery,
      labourHours: cake.labourHours, markup: cake.markup, myPrice: cake.myPrice,
      lines: cake.lines.map((line) => ({
        ingredientId: line.ingredientId === null ? '' : idOf.get(line.ingredientId) ?? '',
        amount: line.amount, unit: line.unit,
      })),
    })),
  }, null, 2);
}
```

- **Move old data** is offered only while the account has no cakes and no ingredients, so an old file can never overwrite or double her work. Otherwise: "Your account already has cakes, so old data can’t be moved in."
- **Compare with the old app** appears when the phone still holds old data and the account isn't empty. It runs `findProblems` without moving anything and shows "Everything matches." or the list. This covers a move whose check was interrupted.

- [ ] **Step 1: Write the failing tests.**

`tests/import/backup.test.ts`:

```ts
import { expect, it } from 'vitest';
import type { Workspace } from '../../src/data/workspace';
import { costCake } from '../../src/domain/cost';
import { toBackup } from '../../src/import/backup';
import { parseLegacy } from '../../src/import/legacy';
import { expectedCosts } from '../../src/import/preview';

const base = { legacyId: null, note: '', checkedOn: null, deletedAt: null };
const costs = { box: 1.5, energy: 0.8, delivery: 0, labourHours: 2.5, markup: 60 };
const workspace: Workspace = {
  settings: { hourlyRate: 12, box: 1.5, energy: 0.8, delivery: 0, markup: 60, menuTitle: 'Menu' },
  ingredients: [
    { ...base, id: 'new-1', name: 'Flour', price: 0.89, amount: 1, unit: 'kg', checkedOn: '2026-07-18' },
    { ...base, id: 'new-2', legacyId: 'i-eggs', name: 'Eggs', price: 2.39, amount: 12, unit: 'piece' },
    { ...base, id: 'used', name: 'Old butter', price: 2.49, amount: 250, unit: 'g', deletedAt: '2026-12-01T00:00:00Z' },
    { ...base, id: 'unused', name: 'Gone', price: 1, amount: 1, unit: 'g', deletedAt: '2026-12-01T00:00:00Z' },
  ],
  cakes: [{
    ...costs, id: 'cake-1', legacyId: null, name: 'Lemon cake', type: 'dessert', tinCm: null, description: 'Fresh 🍋',
    weightLabel: '1,2 kg', onMenu: false, myPrice: 48, version: 4, lines: [
      { ingredientId: 'new-1', amount: 149.38271604938272, unit: 'g' },
      { ingredientId: 'new-2', amount: 3, unit: 'piece' }, { ingredientId: 'used', amount: 100, unit: 'g' },
    ],
  }],
};

it('reads back with nothing lost and the same price', () => {
  const data = parseLegacy(toBackup(workspace, '2026-12-22T00:00:00Z'));
  expect(data.issues).toEqual([]);
  expect(data.settings).toEqual(workspace.settings);
  expect(data.ingredients.map((item) => item.name)).toEqual(['Flour', 'Eggs', 'Old butter']);
  expect(data.cakes[0]).toMatchObject({ name: 'Lemon cake', type: 'dessert', tinCm: null, description: 'Fresh 🍋', onMenu: false, myPrice: 48 });
  const before = costCake(workspace.cakes[0]!, (id) => workspace.ingredients.find((item) => item.id === id), workspace.settings);
  const after = expectedCosts(data)[0]!.cost;
  expect(after.problems).toEqual([]);
  expect(after.total).toBe(before.total);
  expect(after.price).toBe(48);
});
```

  - `menu.spec.ts`: switches are stored; the count; weight and description reach the poster's text; six cakes make two posters; the downloads have the right names; no share button where sharing files isn't supported.
  - `settings.spec.ts`: costs are stored and used by the next new cake but not by existing ones; the hourly rate changes existing cakes and lists them; the saved copy reads back into a second, empty account with every price the same; the move isn't offered in an account with cakes; the comparison finds a renamed cake; signing out with a draft asks first.
- [ ] **Step 2: See them fail, build, run everything, and commit** with the message `Add the menu, tickets and settings`.

---

### Task 9: Install, offline start and the wide layout

**Files:** Modify `vite.config.ts`, `tsconfig.json` (add `vite-plugin-pwa/react` to `types`), `index.html`, `src/app/App.tsx`; create `public/icon-192.png`, `icon-512.png`, `icon-maskable-512.png`, `apple-touch-icon.png`. Test: `tests/e2e/install.spec.ts`, `tests/e2e/wide.spec.ts`.

- [ ] **Step 1: Write the failing tests.**
  - `install.spec.ts`: after one visit, go offline and reload `/`, `/pantry` and a cake: all open with her data. A poster can be drawn offline. A new version shows "A new version of Fofa is ready." with "Update", and never reloads by itself.
  - `wide.spec.ts` at 1280 px: navigation on the left, the cake list stays beside the open cake, the edit screen shows the recipe and the costs side by side, and no text line is longer than 75 characters.
- [ ] **Step 2: Make it installable**

```ts
VitePWA({
  registerType: 'prompt',
  manifest: {
    name: 'Fofa', short_name: 'Fofa', description: 'Cake costs and prices.', lang: 'en',
    start_url: '/', display: 'standalone', background_color: '#FFFFFF', theme_color: '#FFE6EC',
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  },
  workbox: { globPatterns: ['**/*.{js,css,html,woff2,png,svg}'], navigateFallback: '/index.html' },
})
```

Never cache Supabase responses in the service worker: the workspace cache already covers them, and sign-in answers must not be stored. Make the icons from `legacy/assets/fofa-seal.png` on `#FFE6EC`, with the seal inside the safe zone of the maskable one. Update with `useRegisterSW`, and update only when no edit is open.

- [ ] **Step 3: Build the wide layout, run everything, and commit** with the message `Make Fofa installable and add the wide layout`.

---

### Task 10: Finish

- [ ] **Step 1:** Replace `docs/design-system.md` with the rules in this plan's constraints, the tokens, and one line on when to use each part in `src/ui/`. Delete `design-qa.md`, which describes the old app.
- [ ] **Step 2:** Walk through every screen at 360, 390, 768, 1024 and 1280 px with the sample data, with 40 cakes and 80 ingredients, and with very long names. Fix what breaks.
- [ ] **Step 3:** Measure on the production build, with Chrome slowed to a mid-range phone: the cake list shows from the cache in under 1 s, and typing in the recipe search never lags.
- [ ] **Step 4:** Run `npm run build && npm test && npm run test:db && npm run test:e2e`, then the search for private data from the phase 1 plan, task 7, step 6.
- [ ] **Step 5 (Owner):** On a real Android phone, on the test link: install it, sign in, enter a cake, make a poster and a ticket, and open it in flight mode.

**Phase 2 is done when** everything the old app does works on the test link on a phone, and all tests pass. Oksana's real data moves only in phase 3, after her export has been tested (phase 1 plan, task 9).

## Decide or do before phase 3

- Recognise the older versions of the old app's example data (`isUntouchedSample`), so a phone that only holds examples isn't offered a move.
- Delete the owner's test data from the hosted project.

The nightly backup from phase 1, task 8, was put on hold on 2026-12-22, so the hosted database has no automatic copy. "Save a copy" in Settings depends on someone remembering it. Before Oksana's cakes move, the owner should confirm that this is enough, or switch the backup on.
