# Fofa phase 1: safe data. Implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Oksana's cakes, prices and pantry can be moved from her phone into a private Supabase account, with every price unchanged and a tested backup every night.

**Architecture:** A React app talks directly to Supabase. Cost maths and the old-data reader are pure functions, checked against the old app's real code. Postgres enforces who can see what, and saves a cake and its recipe in one transaction. A separate private repo backs up the database nightly and restores each copy to prove it works.

**Tech stack:** Vite 8, React 19, TypeScript 7, Vitest 5, supabase-js 2, Supabase CLI 3, Postgres, GitHub Actions, Vercel.

**Spec:** `docs/superpowers/specs/2026-12-22-fofa-rework-design.md`, phase 1.

## Global constraints

- `fofa-cakes` is a **public** repo. Never commit a secret key, a database password, anyone's email address, or Oksana's export. Only the project URL and the publishable key may appear in code.
- Work on the branch `rework`. `main` is the live app and stays untouched until phase 3.
- Commits, pushes and PRs use only the GitHub account `sandroleks`. Check `git config user.email` before the first commit. Run `gh` as `GH_TOKEN=$(gh auth token --user sandroleks) gh …`.
- Every price must match the old app to the cent. Nothing is rounded in calculations or in the database.
- Weight and volume are never converted into each other.
- The old data on the phone (`localStorage` key `fofa-cost-v1`) is read, never changed or removed.
- App text is in English. Money is shown the Portuguese way: `64,89 €`.
- Node 22.12 or later. Install the exact versions given in task 1.
- Supabase CLI 3 works on the **local** database by default. Only `--remote` reaches the hosted one.
- Phase 1 screens are deliberately plain. The design, offline reading and unsaved drafts belong to phase 2.

## Status

Tasks 1 to 6 are built and reviewed on the branch `rework`. Reviews changed several files after this plan was written, most of all `src/import/legacy.ts`, `src/import/move.ts`, `src/app/` and the three migrations. **The code in the repo is right where it differs from the listings in tasks 1 to 6.** Tasks 7 to 9 were corrected after the final review.

## What was already checked

The code below was written and tried in a scratch folder on 2026-12-22:

- Unit tests pass, the types check and the app builds.
- The three database scripts ran on a plain Postgres 18 with stand-ins for Supabase's roles. Saving, importing, and attempts to reach another account's data behaved as intended.
- **Not yet run:** the tests in `tests/db/`, which need Docker; the backup job; and Google sign-in. Expect to adjust small things there.

## Steps only the owner can do

These involve passwords, account sign-ins or accepting terms. They are marked **Owner** in the tasks.

| When | What |
|---|---|
| Before task 3 | Start Docker Desktop |
| Task 7 | Reset the database password, sign in to the Supabase CLI, set up Google sign-in, add the allowed email addresses |
| Task 8 | Approve creating the private backup repo and add its secret |
| Task 9 | Send Oksana's export and sign in to test |

## Files

| Path | Responsibility |
|---|---|
| `legacy/` | The old app, moved unchanged. Used by the parity tests, removed in phase 3 |
| `src/domain/` | Types, units, cost maths, number formats. No network, no React |
| `src/data/` | Supabase connection, loading everything, saving a cake |
| `src/import/` | Reading old data, moving it, checking the result |
| `src/app/` | Minimal screens: sign in, cake list, move data |
| `supabase/migrations/` | Tables, access rules, `save_cake`, `import_legacy` |
| `tests/domain`, `tests/import` | Fast tests, no database |
| `tests/db` | Tests against a local Supabase |
| `private/` | Git-ignored. Holds the real export for local testing |

---

### Task 1: Project setup and cost maths

**Files:**
- Move: `index.html`, `js/`, `css/`, `assets/` to `legacy/`
- Create: `package.json`, `tsconfig.json`, `vite.config.ts`, `vercel.json`, `src/domain/types.ts`, `src/domain/units.ts`, `src/domain/cost.ts`, `src/domain/format.ts`
- Modify: `.gitignore`
- Test: `tests/domain/cost.test.ts`

**Interfaces:**
- Produces: types `Unit`, `CakeType`, `Settings`, `Ingredient`, `CakeLine`, `Cake`, and `DEFAULT_SETTINGS`; `isUnit(value)`, `compatible(a, b)`, `toBase(amount, unit)`; `unitCost(item): number | null`; `costCake(cake, lookup, settings): CakeCost`; `eur(value): string`; `parseNumber(value): number | null`.

- [ ] **Step 1: Create the branch and move the old app**

```bash
git switch main && git pull --ff-only && git switch -c rework
git config user.name && git config user.email   # must be sandroleks
mkdir legacy && git mv index.html js css assets legacy/
```

- [ ] **Step 2: Add the project files**

Append to `.gitignore`:

```
node_modules
dist
private
.env*.local
supabase/.temp
supabase/.branches
```

`package.json`:

```json
{
  "name": "fofa",
  "private": true,
  "version": "2.0.0",
  "type": "module",
  "engines": {
    "node": ">=22.12"
  },
  "scripts": {
    "dev": "vite",
    "build": "tsc --noEmit && vite build",
    "typecheck": "tsc --noEmit",
    "test": "vitest run --project unit",
    "test:db": "vitest run --project db"
  }
}
```

`tsconfig.json`:

```json
{
  "compilerOptions": {
    "target": "ES2023",
    "lib": ["ES2023", "DOM", "DOM.Iterable"],
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "jsx": "react-jsx",
    "strict": true,
    "noUncheckedIndexedAccess": true,
    "verbatimModuleSyntax": true,
    "skipLibCheck": true,
    "noEmit": true,
    "types": ["vite/client", "node"]
  },
  "include": ["src", "tests", "vite.config.ts"]
}
```

`vite.config.ts`:

```ts
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  test: {
    projects: [
      { test: { name: 'unit', include: ['tests/{domain,import}/**/*.test.ts'] } },
      {
        test: {
          name: 'db',
          include: ['tests/db/**/*.test.ts'],
          globalSetup: 'tests/db/setup.ts',
          fileParallelism: false,
          testTimeout: 15_000,
        },
      },
    ],
  },
});
```

`vercel.json`:

```json
{
  "$schema": "https://openapi.vercel.sh/vercel.json",
  "framework": "vite",
  "buildCommand": "npm run build",
  "outputDirectory": "dist"
}
```

```bash
npm i -E @supabase/supabase-js@2.121.0 react@19.3.1 react-dom@19.3.1
npm i -E -D vite@8.4.5 @vitejs/plugin-react@6.4.0 typescript@7.1.2 vitest@5.1.2 supabase@3.7.0 pg@8.23.1 @types/pg@8.23.1 @types/react@19.3.4 @types/react-dom@19.3.0 @types/node@22
```

- [ ] **Step 3: Write the failing test**

`tests/domain/cost.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { costCake, unitCost, type CostInput } from '../../src/domain/cost';
import { eur, parseNumber } from '../../src/domain/format';
import type { Ingredient } from '../../src/domain/types';

const flour: Ingredient = {
  id: 'flour', legacyId: null, name: 'Flour', price: 2, amount: 1, unit: 'kg',
  note: '', checkedOn: null, deletedAt: null,
};
const lookup = (id: string) => (id === 'flour' ? flour : undefined);
const cake: CostInput = {
  lines: [{ ingredientId: 'flour', amount: 500, unit: 'g' }],
  box: 1, energy: 0.5, delivery: 0.5, labourHours: 2, markup: 50, myPrice: null,
};

describe('costCake', () => {
  it('adds up costs and suggests a price', () => {
    const cost = costCake(cake, lookup, { hourlyRate: 10 });
    expect(cost).toMatchObject({ ingredients: 1, extras: 2, labour: 20, total: 23, suggestedPrice: 34.5, price: 34.5, keep: 11.5 });
    expect(cost.problems).toEqual([]);
  });

  it('uses her price when she set one, and shows a loss as negative', () => {
    expect(costCake({ ...cake, myPrice: 20 }, lookup, { hourlyRate: 10 })).toMatchObject({
      suggestedPrice: 34.5, price: 20, keep: -3,
    });
  });

  it.each([
    ['no-ingredient', { ingredientId: null, amount: 1, unit: 'g' as const }],
    ['no-ingredient', { ingredientId: 'gone', amount: 1, unit: 'g' as const }],
    ['unit', { ingredientId: 'flour', amount: 1, unit: 'ml' as const }],
    ['no-amount', { ingredientId: 'flour', amount: null, unit: 'g' as const }],
  ])('reports %s instead of guessing', (problem, line) => {
    const cost = costCake({ ...cake, lines: [line] }, lookup, { hourlyRate: 10 });
    expect(cost.problems.map((item) => item.problem)).toEqual([problem]);
    expect(cost.ingredients).toBe(0);
  });

  it('has no unit cost without a package amount', () => {
    expect(unitCost({ ...flour, amount: null })).toBeNull();
    expect(unitCost(flour)).toBe(0.002);
  });
});

describe('numbers', () => {
  it('shows euros the Portuguese way', () => {
    expect(eur(64.886).replace(/\s/g, ' ')).toBe('64,89 €');
  });

  it.each([['1,5', 1.5], [' 2 ', 2], ['.5', 0.5], ['-3', -3], ['', null], ['-', null], ['1,2 kg', null], [null, null], [Infinity, null]])(
    'reads %j as %j',
    (input, expected) => expect(parseNumber(input)).toBe(expected),
  );
});
```

- [ ] **Step 4: Run it and see it fail**

Run: `npm test`
Expected: FAIL, because `src/domain/cost` can't be found.

- [ ] **Step 5: Write the code**

`src/domain/types.ts`:

```ts
export type Unit = 'g' | 'kg' | 'ml' | 'L' | 'piece';
export type CakeType = 'cheesecake' | 'cake' | 'dessert';

export interface Settings {
  hourlyRate: number;
  box: number;
  energy: number;
  delivery: number;
  markup: number;
  menuTitle: string;
}

export interface Ingredient {
  id: string;
  legacyId: string | null;
  name: string;
  price: number;
  /** Package amount. Null only when an import had no usable amount. */
  amount: number | null;
  unit: Unit;
  note: string;
  /** YYYY-MM-DD */
  checkedOn: string | null;
  deletedAt: string | null;
}

export interface CakeLine {
  /** Null only when an import had no matching ingredient. */
  ingredientId: string | null;
  /** Null only when an import had no usable amount. */
  amount: number | null;
  unit: Unit;
}

export interface Cake {
  id: string;
  legacyId: string | null;
  name: string;
  type: CakeType;
  tinCm: number | null;
  description: string;
  weightLabel: string;
  onMenu: boolean;
  box: number;
  energy: number;
  delivery: number;
  labourHours: number;
  markup: number;
  /** Null means "use the suggested price". */
  myPrice: number | null;
  /** 0 for a cake that has never been saved. */
  version: number;
  lines: CakeLine[];
}

export const DEFAULT_SETTINGS: Settings = {
  hourlyRate: 12,
  box: 1.5,
  energy: 0.8,
  delivery: 0,
  markup: 60,
  menuTitle: 'Menu',
};
```

`src/domain/units.ts`:

```ts
import type { Unit } from './types';

type Family = 'weight' | 'volume' | 'count';

const UNITS: Record<Unit, { family: Family; factor: number }> = {
  g: { family: 'weight', factor: 1 },
  kg: { family: 'weight', factor: 1000 },
  ml: { family: 'volume', factor: 1 },
  L: { family: 'volume', factor: 1000 },
  piece: { family: 'count', factor: 1 },
};

export function isUnit(value: unknown): value is Unit {
  return typeof value === 'string' && Object.hasOwn(UNITS, value);
}

/** Weight and volume never convert into each other: that would be guessing with money. */
export function compatible(a: Unit, b: Unit): boolean {
  return UNITS[a].family === UNITS[b].family;
}

/** Amount in grams, millilitres or pieces. */
export function toBase(amount: number, unit: Unit): number {
  return amount * UNITS[unit].factor;
}
```

`src/domain/cost.ts`:

```ts
import type { Cake, CakeLine, Ingredient, Settings } from './types';
import { compatible, toBase } from './units';

export type LineProblem = 'no-ingredient' | 'unit' | 'no-price' | 'no-amount';

export interface LineCost {
  line: CakeLine;
  cost: number;
  problem: LineProblem | null;
}

export interface CakeCost {
  lines: LineCost[];
  problems: LineCost[];
  ingredients: number;
  extras: number;
  labour: number;
  total: number;
  suggestedPrice: number;
  /** Her price if she set one, otherwise the suggested price. */
  price: number;
  /** Price minus every cost, her time included. Negative means a loss. */
  keep: number;
}

export type IngredientLookup = (id: string) => Ingredient | undefined;
export type CostInput = Pick<
  Cake,
  'lines' | 'box' | 'energy' | 'delivery' | 'labourHours' | 'markup' | 'myPrice'
>;

/** Cost of one gram, millilitre or piece. Null when it can't be worked out. */
export function unitCost(item: Pick<Ingredient, 'price' | 'amount' | 'unit'>): number | null {
  if (item.amount === null || !(item.amount > 0) || !(item.price >= 0)) return null;
  return item.price / toBase(item.amount, item.unit);
}

function costLine(line: CakeLine, lookup: IngredientLookup): LineCost {
  const blocked = (problem: LineProblem): LineCost => ({ line, cost: 0, problem });

  const ingredient = line.ingredientId === null ? undefined : lookup(line.ingredientId);
  if (!ingredient) return blocked('no-ingredient');
  if (!compatible(line.unit, ingredient.unit)) return blocked('unit');
  const perBase = unitCost(ingredient);
  if (perBase === null) return blocked('no-price');
  if (line.amount === null || !(line.amount > 0)) return blocked('no-amount');
  return { line, cost: perBase * toBase(line.amount, line.unit), problem: null };
}

/** Nothing is rounded here. Round only when showing a number. */
export function costCake(
  cake: CostInput,
  lookup: IngredientLookup,
  settings: Pick<Settings, 'hourlyRate'>,
): CakeCost {
  const lines = cake.lines.map((line) => costLine(line, lookup));
  const ingredients = lines.reduce((sum, line) => sum + line.cost, 0);
  const extras = cake.box + cake.energy + cake.delivery;
  const labour = cake.labourHours * settings.hourlyRate;
  const total = ingredients + extras + labour;
  const suggestedPrice = total * (1 + cake.markup / 100);
  const price = cake.myPrice ?? suggestedPrice;

  return {
    lines,
    problems: lines.filter((line) => line.problem !== null),
    ingredients,
    extras,
    labour,
    total,
    suggestedPrice,
    price,
    keep: price - total,
  };
}
```

`src/domain/format.ts`:

```ts
const euros = new Intl.NumberFormat('pt-PT', { style: 'currency', currency: 'EUR' });

/** 12.5 -> "12,50 €" */
export function eur(value: number): string {
  return euros.format(value);
}

/** Accepts "1,5", "1.5" and " 2 ". Null when there is no number. */
export function parseNumber(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value !== 'string') return null;
  const text = value.replace(/\s/g, '').replace(',', '.');
  if (!/^-?(\d+\.?\d*|\.\d+)$/.test(text)) return null;
  return Number.parseFloat(text);
}
```

- [ ] **Step 6: Run the tests and the type check**

Run: `npm test && npm run typecheck`
Expected: PASS, with no type errors.

- [ ] **Step 7: Commit**

```bash
git add -A legacy src tests package.json package-lock.json tsconfig.json vite.config.ts vercel.json .gitignore
git status --short   # .codex/ and private/ must not be staged
git commit -m "Start the rework: project setup and cost maths"
```

---

### Task 2: Read the old data

**Files:**
- Create: `src/import/sample.ts` (generated), `src/import/legacy.ts`, `src/import/preview.ts`
- Test: `tests/helpers/legacyApp.ts`, `tests/helpers/fixtures.ts`, `tests/import/legacy.test.ts`

**Interfaces:**
- Consumes: `parseNumber`, `isUnit`, `compatible`, `costCake` and the types from task 1.
- Produces: `LEGACY_STORAGE_KEY`; `parseLegacy(json: string): ImportData` (throws an `Error` with a readable message); `isUntouchedSample(data): boolean`; types `ImportData`, `ImportIngredient`, `ImportCake`, `ImportLine`, `ImportIssue`; `expectedCosts(data): ExpectedCake[]`; test fixtures `sampleJson` and `messyJson`.

- [ ] **Step 1: Generate the old app's example data from its own code**

```bash
mkdir -p src/import && node -e '
const fs = require("fs"), vm = require("vm");
const stored = {}, win = {};
const ctx = vm.createContext({ window: win, localStorage: { getItem: () => null, setItem(k, v) { stored[k] = v; } } });
for (const f of ["format", "units", "store"]) { vm.runInContext(fs.readFileSync(`legacy/js/${f}.js`, "utf8"), ctx); Object.assign(ctx, win); }
win.S.load();
fs.writeFileSync("src/import/sample.ts", "/** The example data the old app started with. Used only to recognise it. */\nexport const SAMPLE = " + JSON.stringify(JSON.parse(stored["fofa-cost-v1"]), null, 2) + ";\n");'
```

Check: the file lists 8 ingredients and 1 recipe, `Basque cheesecake`.

- [ ] **Step 2: Write the test helpers and the failing test**

`tests/helpers/legacyApp.ts`:

```ts
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

interface LegacyCost {
  ingredientCost: number;
  extrasCost: number;
  labourCost: number;
  totalCost: number;
  price: number;
  my?: { price: number };
}
interface LegacyState {
  settings: { hourlyRate: number };
  ingredients: { id: string }[];
  recipes: { id: string; name: string; myPrice: number | null }[];
}
interface LegacyApp {
  S: { normalise(raw: unknown): LegacyState };
  C: { costRecipe(recipe: unknown, lookup: (id: string) => unknown, settings: unknown): LegacyCost };
}

/** Runs the real old scripts, so parity is checked against them and not a copy. */
export function loadLegacyApp(): LegacyApp {
  const window: Record<string, unknown> = {};
  const context = vm.createContext({ window });
  for (const name of ['format', 'units', 'store', 'costing']) {
    vm.runInContext(readFileSync(`legacy/js/${name}.js`, 'utf8'), context);
    Object.assign(context, window);
  }
  return window as unknown as LegacyApp;
}

export function legacyCosts(json: string): { id: string; name: string; myPrice: number | null; cost: LegacyCost }[] {
  const { S, C } = loadLegacyApp();
  const state = S.normalise(JSON.parse(json));
  const lookup = (id: string) => state.ingredients.find((item) => item.id === id) ?? null;
  return state.recipes.map((recipe) => ({
    id: recipe.id,
    name: recipe.name,
    myPrice: recipe.myPrice,
    cost: C.costRecipe(recipe, lookup, state.settings),
  }));
}
```

`tests/helpers/fixtures.ts`:

```ts
import { SAMPLE } from '../../src/import/sample';

export const sampleJson = JSON.stringify(SAMPLE);

/** Every odd shape the old app could have stored. */
export const messyJson = JSON.stringify({
  settings: { hourlyRate: '13,5', box: -2, markup: 75 },
  ingredients: [
    { id: 'flour', name: 'Flour', price: 0.89, amount: 1, unit: 'kg', checked: '2026-07-18' },
    { id: 'milk', name: 'Milk', price: '1,15', amount: 1, unit: 'L', checked: '2026-02-31' },
    { id: 'eggs', name: 'Eggs', price: 2.39, amount: 12, unit: 'piece' },
    { id: 'salt', name: 'Salt', price: 0.5, amount: 0, unit: 'g' },
    { id: 'flour', name: 'Second flour', price: 2, amount: 1, unit: 'kg' },
  ],
  recipes: [
    {
      id: 'scaled', name: 'Scaled', type: 'cake', tinCm: 22, menuVisible: false, labourHours: 1.25,
      lines: [
        { id: 'a', ingredientId: 'flour', amount: 149.38271604938272, unit: 'g' },
        { id: 'b', ingredientId: 'milk', amount: 0.25, unit: 'L' },
        { id: 'c', ingredientId: 'eggs', amount: 4.481481481481482, unit: 'g' },
      ],
    },
    { id: 'priced', name: 'Priced', type: 'dessert', tinCm: 0, myPrice: 42.5, lines: [{ ingredientId: 'flour', amount: 1, unit: 'kg' }] },
    { id: 'free', name: 'Free', type: 'pie', myPrice: 0, lines: [{ ingredientId: 'flour', amount: 300, unit: 'g' }] },
    {
      id: 'broken', name: '', markup: 'lots',
      lines: [
        { ingredientId: 'gone', amount: 5, unit: 'g' },
        { ingredientId: 'flour', amount: null, unit: 'g' },
        { ingredientId: 'flour', amount: -3, unit: 'g' },
        { ingredientId: 'salt', amount: 5, unit: 'g' },
        null,
      ],
    },
  ],
});
```

`tests/import/legacy.test.ts`:

```ts
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { isUntouchedSample, parseLegacy } from '../../src/import/legacy';
import { expectedCosts } from '../../src/import/preview';
import { messyJson, sampleJson } from '../helpers/fixtures';
import { legacyCosts } from '../helpers/legacyApp';

/** Oksana's real export. Git-ignored: it must never be committed. */
const PRIVATE_EXPORT = 'private/export.json';

function expectSameMoney(json: string) {
  const before = legacyCosts(json);
  const after = expectedCosts(parseLegacy(json));
  expect(after).toHaveLength(before.length);
  before.forEach((old, index) => {
    const now = after[index]!.cost;
    expect(now.ingredients).toBeCloseTo(old.cost.ingredientCost, 9);
    expect(now.extras).toBeCloseTo(old.cost.extrasCost, 9);
    expect(now.labour).toBeCloseTo(old.cost.labourCost, 9);
    expect(now.total).toBeCloseTo(old.cost.totalCost, 9);
    expect(now.suggestedPrice).toBeCloseTo(old.cost.price, 9);
    // A stored price of 0 € deliberately becomes "use the suggested price".
    const oldPrice = old.myPrice ? old.myPrice : old.cost.price;
    expect(now.price).toBeCloseTo(oldPrice, 9);
  });
}

describe('money stays the same', () => {
  it('for the sample data', () => expectSameMoney(sampleJson));
  it('for incomplete and odd data', () => expectSameMoney(messyJson));
  it.skipIf(!existsSync(PRIVATE_EXPORT))('for the real export', () =>
    expectSameMoney(readFileSync(PRIVATE_EXPORT, 'utf8')));
});

describe('parseLegacy', () => {
  const data = parseLegacy(messyJson);
  const cake = (id: string) => data.cakes.find((item) => item.legacyId === id)!;

  it('cleans settings', () => {
    expect(data.settings).toEqual({ hourlyRate: 13.5, box: 0, energy: 0.8, delivery: 0, markup: 75, menuTitle: 'Menu' });
  });

  it('keeps both rows when ids repeat', () => {
    expect(data.ingredients.map((item) => item.legacyId)).toEqual(['flour', 'milk', 'eggs', 'salt', 'flour#2']);
  });

  it('drops impossible dates but keeps the ingredient', () => {
    expect(data.ingredients.map((item) => item.checkedOn)).toEqual(['2026-07-18', null, null, null, null]);
  });

  it('repairs units the way the old app did', () => {
    expect(cake('scaled').lines[2]).toEqual({ ingredientLegacyId: 'eggs', amount: 4.481481481481482, unit: 'piece' });
  });

  it('fills gaps in a cake', () => {
    expect(cake('broken')).toMatchObject({ name: 'Untitled cake', type: 'cake', markup: 75, onMenu: true, tinCm: 18 });
    expect(cake('priced').tinCm).toBeNull();
  });

  it('lists everything she needs to complete', () => {
    expect(data.issues).toEqual([
      { where: 'Salt', message: 'Enter the package amount.' },
      { where: 'Free', message: 'The price was 0 €, so it now uses the suggested price.' },
      { where: 'Untitled cake', message: 'An ingredient was removed from the pantry. Choose a new one.' },
      { where: 'Untitled cake', message: 'Enter the amount of Flour.' },
      { where: 'Untitled cake', message: 'Enter the amount of Flour.' },
    ]);
  });

  it('refuses files that are not backups', () => {
    expect(() => parseLegacy('hello')).toThrow('This is not a Fofa backup file.');
    expect(() => parseLegacy('{"a":1}')).toThrow('This file has no cakes or ingredients.');
    expect(() => parseLegacy('null')).toThrow('This file has no cakes or ingredients.');
  });
});

describe('isUntouchedSample', () => {
  it('recognises the examples and nothing else', () => {
    expect(isUntouchedSample(parseLegacy(sampleJson))).toBe(true);
    expect(isUntouchedSample(parseLegacy(sampleJson.replace('0.89', '0.99')))).toBe(false);
  });
});
```

- [ ] **Step 3: Run it and see it fail**

Run: `npm test`
Expected: FAIL, because `src/import/legacy` can't be found.

- [ ] **Step 4: Write the code**

`src/import/legacy.ts`:

```ts
import { parseNumber } from '../domain/format';
import { DEFAULT_SETTINGS, type CakeType, type Settings, type Unit } from '../domain/types';
import { compatible, isUnit } from '../domain/units';
import { SAMPLE } from './sample';

export const LEGACY_STORAGE_KEY = 'fofa-cost-v1';

export interface ImportIngredient {
  legacyId: string;
  name: string;
  price: number;
  amount: number | null;
  unit: Unit;
  note: string;
  checkedOn: string | null;
}

export interface ImportLine {
  ingredientLegacyId: string | null;
  amount: number | null;
  unit: Unit;
}

export interface ImportCake {
  legacyId: string;
  name: string;
  type: CakeType;
  tinCm: number | null;
  description: string;
  weightLabel: string;
  onMenu: boolean;
  box: number;
  energy: number;
  delivery: number;
  labourHours: number;
  markup: number;
  myPrice: number | null;
  lines: ImportLine[];
}

/** Something she needs to complete by hand after the move. */
export interface ImportIssue {
  where: string;
  message: string;
}

export interface ImportData {
  settings: Settings;
  ingredients: ImportIngredient[];
  cakes: ImportCake[];
  issues: ImportIssue[];
}

type Raw = Record<string, unknown>;

const isRaw = (value: unknown): value is Raw =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const rows = (value: unknown): Raw[] => (Array.isArray(value) ? value.filter(isRaw) : []);
const text = (value: unknown): string =>
  value === null || value === undefined || value === false ? '' : String(value);
const atLeastZero = (value: unknown, fallback: number): number =>
  Math.max(0, parseNumber(value) ?? fallback);
const aboveZero = (value: unknown): number | null => {
  const number = parseNumber(value);
  return number !== null && number > 0 ? number : null;
};

function isDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

/** Old ids were unique in practice. If a file breaks that, keep both rows. */
function idMaker(prefix: string) {
  const seen = new Set<string>();
  return (value: unknown, index: number): string => {
    const base = text(value) || `${prefix}-${index + 1}`;
    let id = base;
    for (let n = 2; seen.has(id); n += 1) id = `${base}#${n}`;
    seen.add(id);
    return id;
  };
}

/**
 * Reads what the old app stored or exported. Mirrors `normalise` in
 * legacy/js/store.js, except that unusable amounts become null and are reported.
 */
export function parseLegacy(json: string): ImportData {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    throw new Error('This is not a Fofa backup file.');
  }
  if (!isRaw(raw) || (!Array.isArray(raw.ingredients) && !Array.isArray(raw.recipes))) {
    throw new Error('This file has no cakes or ingredients.');
  }

  const issues: ImportIssue[] = [];
  const rawSettings = isRaw(raw.settings) ? raw.settings : {};
  const settings: Settings = {
    hourlyRate: atLeastZero(rawSettings.hourlyRate, DEFAULT_SETTINGS.hourlyRate),
    box: atLeastZero(rawSettings.box, DEFAULT_SETTINGS.box),
    energy: atLeastZero(rawSettings.energy, DEFAULT_SETTINGS.energy),
    delivery: atLeastZero(rawSettings.delivery, DEFAULT_SETTINGS.delivery),
    markup: atLeastZero(rawSettings.markup, DEFAULT_SETTINGS.markup),
    menuTitle: text(rawSettings.menuTitle).trim().slice(0, 40) || DEFAULT_SETTINGS.menuTitle,
  };

  const ingredientId = idMaker('ingredient');
  const ingredients = rows(raw.ingredients).map((row, index): ImportIngredient => {
    const name = text(row.name).trim() || 'Unnamed ingredient';
    const amount = aboveZero(row.amount);
    if (amount === null) issues.push({ where: name, message: 'Enter the package amount.' });
    const checked = text(row.checked).slice(0, 10);
    return {
      legacyId: ingredientId(row.id, index),
      name,
      price: atLeastZero(row.price, 0),
      amount,
      unit: isUnit(row.unit) ? row.unit : 'g',
      note: text(row.note),
      checkedOn: isDate(checked) ? checked : null,
    };
  });
  const byId = new Map(ingredients.map((item) => [item.legacyId, item]));

  const cakeId = idMaker('cake');
  const cakes = rows(raw.recipes).map((row, index): ImportCake => {
    const name = text(row.name).trim() || 'Untitled cake';

    const lines = rows(row.lines).map((line): ImportLine => {
      const ingredient = byId.get(text(line.ingredientId));
      const amount = aboveZero(line.amount);
      let unit: Unit = isUnit(line.unit) ? line.unit : 'g';
      // Early versions stored every line in grams. Same repair as the old app.
      if (ingredient && (!isUnit(line.unit) || !compatible(unit, ingredient.unit))) {
        unit = ingredient.unit;
      }
      if (!ingredient) {
        issues.push({ where: name, message: 'An ingredient was removed from the pantry. Choose a new one.' });
      } else if (amount === null) {
        issues.push({ where: name, message: `Enter the amount of ${ingredient.name}.` });
      }
      return { ingredientLegacyId: ingredient?.legacyId ?? null, amount, unit };
    });

    const oldPrice = parseNumber(row.myPrice);
    const myPrice = aboveZero(row.myPrice);
    if (oldPrice !== null && myPrice === null) {
      issues.push({ where: name, message: 'The price was 0 €, so it now uses the suggested price.' });
    }

    return {
      legacyId: cakeId(row.id, index),
      name,
      type: row.type === 'cheesecake' || row.type === 'dessert' ? row.type : 'cake',
      tinCm: aboveZero(parseNumber(row.tinCm) ?? 18),
      description: text(row.description).slice(0, 160),
      weightLabel: text(row.weightLabel).slice(0, 40),
      onMenu: row.menuVisible !== false,
      box: atLeastZero(row.box, settings.box),
      energy: atLeastZero(row.energy, settings.energy),
      delivery: atLeastZero(row.delivery, settings.delivery),
      labourHours: atLeastZero(row.labourHours, 0),
      markup: atLeastZero(row.markup, settings.markup),
      myPrice,
      lines,
    };
  });

  return { settings, ingredients, cakes, issues };
}

/** True when the phone only holds the examples the old app started with. */
export function isUntouchedSample(data: ImportData): boolean {
  const sample = parseLegacy(JSON.stringify(SAMPLE));
  return JSON.stringify(data) === JSON.stringify(sample);
}
```

`src/import/preview.ts`:

```ts
import { costCake, type CakeCost } from '../domain/cost';
import type { Ingredient } from '../domain/types';
import type { ImportData } from './legacy';

export interface ExpectedCake {
  legacyId: string;
  name: string;
  cost: CakeCost;
}

/** What every cake should cost once it has been moved. */
export function expectedCosts(data: ImportData): ExpectedCake[] {
  const byId = new Map<string, Ingredient>(
    data.ingredients.map((item) => [item.legacyId, { ...item, id: item.legacyId, deletedAt: null }]),
  );
  return data.cakes.map((cake) => ({
    legacyId: cake.legacyId,
    name: cake.name,
    cost: costCake(
      {
        ...cake,
        lines: cake.lines.map(({ ingredientLegacyId, ...line }) => ({ ...line, ingredientId: ingredientLegacyId })),
      },
      (id) => byId.get(id),
      data.settings,
    ),
  }));
}
```

- [ ] **Step 5: Run the tests**

Run: `npm test && npm run typecheck`
Expected: PASS. One test is skipped until `private/export.json` exists.

- [ ] **Step 6: Commit**

```bash
git add src/import tests
git commit -m "Read old Fofa data and prove prices stay the same"
```

---

### Task 3: Database tables and access rules

**Files:**
- Create: `supabase/config.jsonc` (generated), `supabase/migrations/20261222000001_schema.sql`, `src/data/workspace.ts`
- Test: `tests/db/setup.ts`, `tests/db/accounts.ts`, `tests/db/access.test.ts`

**Interfaces:**
- Consumes: the types and `DEFAULT_SETTINGS` from task 1.
- Produces: tables `settings`, `ingredients`, `cakes`, `cake_ingredients`; private table `private.members(email)`; `isMember(client): Promise<boolean>`; `loadWorkspace(client): Promise<Workspace>` where `Workspace` is `{ settings, ingredients, cakes }`; test helpers `newAccount({ member })` and `anonymous()`.

- [ ] **Step 1: Start a local Supabase**

**Owner:** start Docker Desktop. Then:

```bash
npx supabase init
npx supabase start -x realtime,storage-api,imgproxy,mailpit,studio,postgres-meta,edge-runtime,logflare,vector,supavisor
npx supabase status -o env
```

Expected: the last command prints `API_URL`, `ANON_KEY`, `SERVICE_ROLE_KEY` and `DB_URL`. If a name differs, change it in `tests/db/setup.ts`. These local keys are not secret and work only on this computer.

- [ ] **Step 2: Write the failing test**

`tests/db/setup.ts`:

```ts
import { execFileSync } from 'node:child_process';
import type { TestProject } from 'vitest/node';

declare module 'vitest' {
  export interface ProvidedContext {
    api: { url: string; publicKey: string; adminKey: string; dbUrl: string };
  }
}

/** Reads the address and keys of the local Supabase. Never the hosted one. */
export default function setup(project: TestProject) {
  let output = '';
  try {
    output = execFileSync('npx', ['supabase', 'status', '-o', 'env'], { encoding: 'utf8', stdio: 'pipe' });
  } catch {
    // Not running: reported below.
  }
  const env = Object.fromEntries(
    [...output.matchAll(/^(\w+)="?([^"\n]*)"?$/gm)].map((match) => [match[1], match[2]]),
  );
  const api = {
    url: env.API_URL ?? '', publicKey: env.ANON_KEY ?? '',
    adminKey: env.SERVICE_ROLE_KEY ?? '', dbUrl: env.DB_URL ?? '',
  };
  if (!/^http:\/\/(127\.0\.0\.1|localhost):/.test(api.url) || !api.publicKey || !api.adminKey || !api.dbUrl) {
    throw new Error('Local Supabase is not running. Start it with: npx supabase start');
  }
  project.provide('api', api);
}
```

`tests/db/accounts.ts`:

```ts
import { randomUUID } from 'node:crypto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import pg from 'pg';
import { inject } from 'vitest';

const api = inject('api');
const options = { auth: { persistSession: false, autoRefreshToken: false } };

/** A brand-new signed-in account. Only members may use Fofa. */
export async function newAccount({ member }: { member: boolean }): Promise<SupabaseClient> {
  const email = `${randomUUID()}@example.com`;
  const password = randomUUID();
  const admin = createClient(api.url, api.adminKey, options);
  const created = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (created.error) throw created.error;

  if (member) {
    const db = new pg.Client({ connectionString: api.dbUrl });
    await db.connect();
    await db.query('insert into private.members (email) values ($1)', [email]);
    await db.end();
  }

  const client = createClient(api.url, api.publicKey, options);
  const signedIn = await client.auth.signInWithPassword({ email, password });
  if (signedIn.error) throw signedIn.error;
  return client;
}

export function anonymous(): SupabaseClient {
  return createClient(api.url, api.publicKey, options);
}
```

`tests/db/access.test.ts`:

```ts
import type { SupabaseClient } from '@supabase/supabase-js';
import { beforeAll, describe, expect, it } from 'vitest';
import { isMember, loadWorkspace } from '../../src/data/workspace';
import { anonymous, newAccount } from './accounts';

const TABLES = ['settings', 'ingredients', 'cakes', 'cake_ingredients'];
const DENIED = '42501';

describe('access', () => {
  let oksana: SupabaseClient;
  let other: SupabaseClient;
  let outsider: SupabaseClient;

  beforeAll(async () => {
    [oksana, other, outsider] = await Promise.all([
      newAccount({ member: true }), newAccount({ member: true }), newAccount({ member: false }),
    ]);
    const costs = { box: 1.5, energy: 0.8, delivery: 0, markup: 60 };
    const settings = await oksana.from('settings').insert({ ...costs, hourly_rate: 12, menu_title: 'Menu' });
    const flour = await oksana.from('ingredients')
      .insert({ name: 'Flour', price: 0.89, amount: 1, unit: 'kg' }).select('id').single();
    const cake = await oksana.from('cakes')
      .insert({ ...costs, name: 'Basque cheesecake', type: 'cheesecake', labour_hours: 2.5 }).select('id').single();
    const line = await oksana.from('cake_ingredients')
      .insert({ cake_id: cake.data?.id, ingredient_id: flour.data?.id, amount: 20, unit: 'g', position: 1 });
    for (const { error } of [settings, flour, cake, line]) if (error) throw error;
  });

  it.each(TABLES)('hides %s from everyone else', async (table) => {
    expect((await oksana.from(table).select('id')).data).not.toHaveLength(0);
    expect((await other.from(table).select('id')).data).toEqual([]);
    expect((await outsider.from(table).select('id')).data).toEqual([]);
    expect((await anonymous().from(table).select('id')).error?.code).toBe(DENIED);
  });

  it('stops another member changing her cakes', async () => {
    const cake = (await loadWorkspace(oksana)).cakes[0]!;
    const { data } = await other.from('cakes').update({ name: 'Changed' }).eq('id', cake.id).select();
    expect(data).toEqual([]);
    expect((await loadWorkspace(oksana)).cakes[0]!.name).toBe('Basque cheesecake');
  });

  it('stops a row being added in her name', async () => {
    const { data } = await oksana.auth.getUser();
    const { error } = await other.from('ingredients').insert({ user_id: data.user!.id, name: 'Salt', price: 1, unit: 'g' });
    expect(error?.code).toBe(DENIED);
  });

  it('lets an outsider store nothing', async () => {
    expect(await isMember(outsider)).toBe(false);
    expect(await isMember(oksana)).toBe(true);
    const { error } = await outsider.from('ingredients').insert({ name: 'Salt', price: 1, unit: 'g' });
    expect(error?.code).toBe(DENIED);
  });

  it('never lets the app erase a cake', async () => {
    const { error } = await oksana.from('cakes').delete().eq('name', 'Basque cheesecake');
    expect(error?.code).toBe(DENIED);
  });
});
```

`src/data/workspace.ts`:

```ts
import type { SupabaseClient } from '@supabase/supabase-js';
import { DEFAULT_SETTINGS, type Cake, type CakeType, type Ingredient, type Settings, type Unit } from '../domain/types';

export interface Workspace {
  settings: Settings;
  /** Includes deleted ingredients, because cakes may still use them. */
  ingredients: Ingredient[];
  cakes: Cake[];
}

interface SettingsRow {
  hourly_rate: number; box: number; energy: number; delivery: number; markup: number; menu_title: string;
}
interface IngredientRow {
  id: string; legacy_id: string | null; name: string; price: number; amount: number | null;
  unit: Unit; note: string; checked_on: string | null; deleted_at: string | null;
}
interface CakeRow {
  id: string; legacy_id: string | null; name: string; type: CakeType; tin_cm: number | null;
  description: string; weight_label: string; on_menu: boolean; box: number; energy: number;
  delivery: number; labour_hours: number; markup: number; my_price: number | null; version: number;
  cake_ingredients: { ingredient_id: string | null; amount: number | null; unit: Unit; position: number }[];
}

export async function isMember(client: SupabaseClient): Promise<boolean> {
  const { data, error } = await client.rpc('is_member');
  if (error) throw error;
  return data === true;
}

export async function loadWorkspace(client: SupabaseClient): Promise<Workspace> {
  const [settings, ingredients, cakes] = await Promise.all([
    client.from('settings').select('*').maybeSingle<SettingsRow>(),
    client.from('ingredients').select('*').order('name').returns<IngredientRow[]>(),
    client.from('cakes').select('*, cake_ingredients(ingredient_id, amount, unit, position)')
      .is('deleted_at', null).order('position').order('created_at').returns<CakeRow[]>(),
  ]);
  const error = settings.error ?? ingredients.error ?? cakes.error;
  if (error) throw error;

  return {
    settings: settings.data ? toSettings(settings.data) : DEFAULT_SETTINGS,
    ingredients: (ingredients.data ?? []).map(toIngredient),
    cakes: (cakes.data ?? []).map(toCake),
  };
}

function toSettings(row: SettingsRow): Settings {
  return {
    hourlyRate: row.hourly_rate, box: row.box, energy: row.energy,
    delivery: row.delivery, markup: row.markup, menuTitle: row.menu_title,
  };
}

function toIngredient(row: IngredientRow): Ingredient {
  return {
    id: row.id, legacyId: row.legacy_id, name: row.name, price: row.price, amount: row.amount,
    unit: row.unit, note: row.note, checkedOn: row.checked_on, deletedAt: row.deleted_at,
  };
}

function toCake(row: CakeRow): Cake {
  return {
    id: row.id, legacyId: row.legacy_id, name: row.name, type: row.type, tinCm: row.tin_cm,
    description: row.description, weightLabel: row.weight_label, onMenu: row.on_menu,
    box: row.box, energy: row.energy, delivery: row.delivery, labourHours: row.labour_hours,
    markup: row.markup, myPrice: row.my_price, version: row.version,
    lines: [...row.cake_ingredients]
      .sort((a, b) => a.position - b.position)
      .map((line) => ({ ingredientId: line.ingredient_id, amount: line.amount, unit: line.unit })),
  };
}
```

- [ ] **Step 3: Run it and see it fail**

Run: `npm run test:db`
Expected: FAIL, because `private.members` does not exist.

- [ ] **Step 4: Write the tables and rules**

`supabase/migrations/20261222000001_schema.sql`:

```sql
-- Nothing in public is reachable until it is granted below.
alter default privileges for role postgres in schema public
  revoke all on tables from anon, authenticated, service_role;
alter default privileges for role postgres
  revoke execute on functions from public;
alter default privileges for role postgres in schema public
  revoke execute on functions from anon, authenticated, service_role;

-- Who may use this Fofa. Filled in from the dashboard; the app can't see it.
create schema private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

create table private.members (
  email text primary key check (email = lower(email)),
  added_at timestamptz not null default now()
);

create function private.is_member() returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from auth.users u
    join private.members m on m.email = lower(u.email)
    where u.id = (select auth.uid()) and u.email_confirmed_at is not null
  );
$$;
grant execute on function private.is_member() to authenticated;

create function public.is_member() returns boolean
language sql stable security invoker set search_path = ''
as $$ select private.is_member(); $$;
grant execute on function public.is_member() to authenticated;

create type public.unit as enum ('g', 'kg', 'ml', 'L', 'piece');
create type public.cake_type as enum ('cheesecake', 'cake', 'dessert');

-- numeric has no fixed scale on purpose: old recipes hold amounts such as
-- 149.38271604938272, and rounding them would change prices.
create table public.settings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique default auth.uid() references auth.users (id) on delete cascade,
  hourly_rate numeric not null check (hourly_rate >= 0),
  box numeric not null check (box >= 0),
  energy numeric not null check (energy >= 0),
  delivery numeric not null check (delivery >= 0),
  markup numeric not null check (markup >= 0),
  menu_title text not null check (length(menu_title) between 1 and 40),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.ingredients (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  legacy_id text,
  name text not null check (btrim(name) <> ''),
  price numeric not null check (price >= 0),
  amount numeric check (amount > 0),
  unit public.unit not null,
  note text not null default '',
  checked_on date,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  unique (user_id, legacy_id)
);

create table public.cakes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  legacy_id text,
  name text not null check (btrim(name) <> ''),
  type public.cake_type not null,
  tin_cm numeric check (tin_cm > 0),
  description text not null default '' check (length(description) <= 160),
  weight_label text not null default '' check (length(weight_label) <= 40),
  on_menu boolean not null default false,
  box numeric not null check (box >= 0),
  energy numeric not null check (energy >= 0),
  delivery numeric not null check (delivery >= 0),
  labour_hours numeric not null check (labour_hours >= 0),
  markup numeric not null check (markup >= 0),
  my_price numeric check (my_price > 0),
  position integer not null default 0,
  version integer not null default 1,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  unique (user_id, legacy_id)
);

create table public.cake_ingredients (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  cake_id uuid not null,
  ingredient_id uuid,
  amount numeric check (amount > 0),
  unit public.unit not null,
  position integer not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (cake_id, position),
  -- Both keys include user_id, so a row can't point at someone else's data.
  foreign key (cake_id, user_id) references public.cakes (id, user_id) on delete cascade,
  foreign key (ingredient_id, user_id) references public.ingredients (id, user_id)
);
create index on public.cake_ingredients (user_id);
create index on public.cake_ingredients (ingredient_id);

create function private.touch() returns trigger
language plpgsql set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create function private.touch_cake() returns trigger
language plpgsql set search_path = ''
as $$
begin
  new.updated_at := now();
  new.version := old.version + 1;
  return new;
end;
$$;

create trigger touch before update on public.settings for each row execute function private.touch();
create trigger touch before update on public.ingredients for each row execute function private.touch();
create trigger touch before update on public.cake_ingredients for each row execute function private.touch();
create trigger touch before update on public.cakes for each row execute function private.touch_cake();

-- Access. Rows are only ever hidden with deleted_at, so the app gets no delete
-- right except on recipe rows, which are replaced whenever a cake is saved.
revoke all on public.settings, public.ingredients, public.cakes, public.cake_ingredients
  from anon, authenticated, service_role;
grant select, insert, update on public.settings, public.ingredients, public.cakes to authenticated;
grant select, insert, delete on public.cake_ingredients to authenticated;

do $$
declare
  t text;
  mine constant text := '(select private.is_member()) and user_id = (select auth.uid())';
begin
  foreach t in array array['settings', 'ingredients', 'cakes', 'cake_ingredients'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy "read own" on public.%I for select to authenticated using (%s)', t, mine);
    execute format('create policy "add own" on public.%I for insert to authenticated with check (%s)', t, mine);
  end loop;
  foreach t in array array['settings', 'ingredients', 'cakes'] loop
    execute format('create policy "change own" on public.%I for update to authenticated using (%s) with check (%s)', t, mine, mine);
  end loop;
end;
$$;
create policy "replace own" on public.cake_ingredients for delete to authenticated
  using ((select private.is_member()) and user_id = (select auth.uid()));
```

- [ ] **Step 5: Apply it and run the tests**

Run: `npx supabase db reset && npm run test:db && npm run typecheck`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add supabase src/data tests/db
git commit -m "Add the database with private access rules"
```

---

### Task 4: Save a cake in one go

**Files:**
- Create: `supabase/migrations/20261222000002_save_cake.sql`, `src/data/saveCake.ts`
- Test: `tests/db/saving.test.ts`

**Interfaces:**
- Consumes: `loadWorkspace`, `newAccount`, type `Cake`.
- Produces: `saveCake(client, cake): Promise<number>`, which returns the new version; `CakeChangedError`, thrown when the cake was changed elsewhere. A cake with `version: 0` is new. Its `id` is created by the app with `crypto.randomUUID()`.

- [ ] **Step 1: Write the failing test**

`tests/db/saving.test.ts`:

```ts
import { randomUUID } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { beforeAll, describe, expect, it } from 'vitest';
import { CakeChangedError, saveCake } from '../../src/data/saveCake';
import { loadWorkspace } from '../../src/data/workspace';
import type { Cake } from '../../src/domain/types';
import { newAccount } from './accounts';

describe('saveCake', () => {
  let client: SupabaseClient;
  let cake: Cake;
  const stored = async () => (await loadWorkspace(client)).cakes.find((item) => item.id === cake.id)!;

  beforeAll(async () => {
    client = await newAccount({ member: true });
    const { data, error } = await client.from('ingredients')
      .insert({ name: 'Flour', price: 0.89, amount: 1, unit: 'kg' }).select('id').single();
    if (error) throw error;
    const line = { ingredientId: data.id as string, unit: 'g' as const };
    cake = {
      id: randomUUID(), legacyId: null, name: 'Lemon cake', type: 'cake', tinCm: 18,
      description: '', weightLabel: '', onMenu: false, box: 1.5, energy: 0.8, delivery: 0,
      labourHours: 2, markup: 60, myPrice: 48, version: 0,
      lines: [{ ...line, amount: 149.38271604938272 }, { ...line, amount: 20 }],
    };
    cake.version = await saveCake(client, cake);
  });

  it('gives back exactly what was saved', async () => {
    expect(await stored()).toEqual({ ...cake, version: 1 });
  });

  it('replaces the recipe and raises the version', async () => {
    cake = { ...cake, name: 'Lemon drizzle', myPrice: null, lines: [cake.lines[1]!] };
    cake.version = await saveCake(client, cake);
    expect(cake.version).toBe(2);
    expect(await stored()).toEqual(cake);
  });

  it('refuses an outdated version', async () => {
    await expect(saveCake(client, { ...cake, name: 'Old edit', version: 1 })).rejects.toThrow(CakeChangedError);
    expect((await stored()).name).toBe('Lemon drizzle');
  });

  it('changes nothing when one ingredient row fails', async () => {
    const broken = { ...cake, name: 'Half saved', lines: [cake.lines[0]!, { ...cake.lines[0]!, amount: -1 }] };
    await expect(saveCake(client, broken)).rejects.toMatchObject({ code: '23514' });
    expect(await stored()).toEqual(cake);
  });
});
```

`src/data/saveCake.ts`:

```ts
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Cake } from '../domain/types';

/** Someone saved this cake elsewhere after it was loaded here. */
export class CakeChangedError extends Error {
  override name = 'CakeChangedError';
}

/** Saves the cake and its recipe together. Returns the new version. */
export async function saveCake(client: SupabaseClient, cake: Cake): Promise<number> {
  const { data, error } = await client.rpc('save_cake', {
    p_cake: {
      id: cake.id, name: cake.name, type: cake.type, tin_cm: cake.tinCm,
      description: cake.description, weight_label: cake.weightLabel, on_menu: cake.onMenu,
      box: cake.box, energy: cake.energy, delivery: cake.delivery,
      labour_hours: cake.labourHours, markup: cake.markup, my_price: cake.myPrice,
      lines: cake.lines.map((line) => ({
        ingredient_id: line.ingredientId, amount: line.amount, unit: line.unit,
      })),
    },
    p_expected_version: cake.version === 0 ? null : cake.version,
  });
  if (error?.message === 'cake_changed') throw new CakeChangedError();
  if (error) throw error;
  return data as number;
}
```

- [ ] **Step 2: Run it and see it fail**

Run: `npm run test:db`
Expected: FAIL, because the function `save_cake` can't be found.

- [ ] **Step 3: Write the database function**

`supabase/migrations/20261222000002_save_cake.sql`:

```sql
-- Saves a cake and its recipe together, or not at all.
-- p_expected_version is the version the app loaded, or null for a new cake.
create function public.save_cake(p_cake jsonb, p_expected_version integer default null)
returns integer
language plpgsql security invoker set search_path = ''
as $$
declare
  v_id uuid := (p_cake ->> 'id')::uuid;
  v_version integer;
begin
  if p_expected_version is null then
    insert into public.cakes (
      id, name, type, tin_cm, description, weight_label, on_menu,
      box, energy, delivery, labour_hours, markup, my_price, position
    )
    select v_id, c.name, c.type, c.tin_cm, c.description, c.weight_label, c.on_menu,
           c.box, c.energy, c.delivery, c.labour_hours, c.markup, c.my_price,
           (select coalesce(max(k.position), 0) + 1 from public.cakes k)
    from jsonb_populate_record(null::public.cakes, p_cake) c
    on conflict (id) do nothing
    returning version into v_version;
  else
    update public.cakes k
    set name = c.name, type = c.type, tin_cm = c.tin_cm, description = c.description,
        weight_label = c.weight_label, on_menu = c.on_menu, box = c.box, energy = c.energy,
        delivery = c.delivery, labour_hours = c.labour_hours, markup = c.markup, my_price = c.my_price
    from jsonb_populate_record(null::public.cakes, p_cake) c
    where k.id = v_id and k.version = p_expected_version and k.deleted_at is null
    returning k.version into v_version;
  end if;

  if v_version is null then
    raise exception 'cake_changed' using errcode = 'PT409';
  end if;

  delete from public.cake_ingredients where cake_id = v_id;
  insert into public.cake_ingredients (cake_id, ingredient_id, amount, unit, position)
  select v_id, (l.value ->> 'ingredient_id')::uuid, (l.value ->> 'amount')::numeric,
         (l.value ->> 'unit')::public.unit, l.ordinality
  from jsonb_array_elements(p_cake -> 'lines') with ordinality l;

  return v_version;
end;
$$;
grant execute on function public.save_cake(jsonb, integer) to authenticated;
```

- [ ] **Step 4: Apply it and run the tests**

Run: `npx supabase db reset && npm run test:db`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add supabase src/data tests/db
git commit -m "Save a cake and its recipe together or not at all"
```

---

### Task 5: Move old data into the account

**Files:**
- Create: `supabase/migrations/20261222000003_import_legacy.sql`, `src/import/move.ts`
- Test: `tests/db/moving.test.ts`

**Interfaces:**
- Consumes: `ImportData`, `expectedCosts`, `loadWorkspace`, `costCake`.
- Produces: `moveToAccount(client, data): Promise<MoveReport>` where `MoveReport` is `{ cakes, ingredients, problems: string[], issues: ImportIssue[] }`; `findProblems(data, saved): string[]`.

Running a move twice adds nothing. It also **updates** nothing, so an account that already holds an older copy keeps the older copy, and the check reports the differences. That is why Oksana's own account must stay empty until phase 3 (see task 9).

- [ ] **Step 1: Write the failing test**

`tests/db/moving.test.ts`:

```ts
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadWorkspace } from '../../src/data/workspace';
import { parseLegacy } from '../../src/import/legacy';
import { findProblems, moveToAccount } from '../../src/import/move';
import { messyJson, sampleJson } from '../helpers/fixtures';
import { newAccount } from './accounts';

const PRIVATE_EXPORT = 'private/export.json';

async function expectCleanMove(json: string) {
  const client = await newAccount({ member: true });
  const data = parseLegacy(json);

  const first = await moveToAccount(client, data);
  expect(first).toMatchObject({ cakes: data.cakes.length, ingredients: data.ingredients.length, problems: [] });
  const before = await loadWorkspace(client);
  expect(before.settings).toEqual(data.settings);

  expect((await moveToAccount(client, data)).problems).toEqual([]);
  expect(await loadWorkspace(client)).toEqual(before);
  return { data, before };
}

describe('moving old data', () => {
  it('moves the sample data once', () => expectCleanMove(sampleJson));
  it('moves incomplete data without losing rows', () => expectCleanMove(messyJson));
  it.skipIf(!existsSync(PRIVATE_EXPORT))('moves the real export', () =>
    expectCleanMove(readFileSync(PRIVATE_EXPORT, 'utf8')));

  it('notices a missing cake and a different price', async () => {
    const { data, before } = await expectCleanMove(messyJson);
    expect(findProblems(data, { ...before, cakes: before.cakes.slice(1) })).toEqual(['Scaled is missing.']);
    expect(findProblems(data, { ...before, settings: { ...before.settings, hourlyRate: 99 } }))
      .toEqual(["Scaled doesn't match the old version."]);
  });
});
```

`src/import/move.ts`:

```ts
import type { SupabaseClient } from '@supabase/supabase-js';
import { loadWorkspace, type Workspace } from '../data/workspace';
import { costCake } from '../domain/cost';
import type { ImportData, ImportIssue } from './legacy';
import { expectedCosts } from './preview';

export interface MoveReport {
  cakes: number;
  ingredients: number;
  /** Cakes that are missing or cost something else after the move. Should be empty. */
  problems: string[];
  /** Gaps the old data already had. */
  issues: ImportIssue[];
}

/** Moves old data into the account, then reads it back and checks every cake. */
export async function moveToAccount(client: SupabaseClient, data: ImportData): Promise<MoveReport> {
  const { error } = await client.rpc('import_legacy', { p_data: toPayload(data) });
  if (error) throw error;
  const saved = await loadWorkspace(client);
  return {
    cakes: data.cakes.length,
    ingredients: data.ingredients.length,
    problems: findProblems(data, saved),
    issues: data.issues,
  };
}

export function findProblems(data: ImportData, saved: Workspace): string[] {
  const ingredients = new Map(saved.ingredients.map((item) => [item.id, item]));
  const cakes = new Map(saved.cakes.map((cake) => [cake.legacyId, cake]));
  const movedIngredients = new Set(saved.ingredients.map((item) => item.legacyId));
  const same = (a: number, b: number) => Math.abs(a - b) < 0.005;

  const problems = data.ingredients
    .filter((item) => !movedIngredients.has(item.legacyId))
    .map((item) => `${item.name} is missing from the pantry.`);

  for (const expected of expectedCosts(data)) {
    const cake = cakes.get(expected.legacyId);
    if (!cake) {
      problems.push(`${expected.name} is missing.`);
      continue;
    }
    const cost = costCake(cake, (id) => ingredients.get(id), saved.settings);
    if (
      !same(cost.total, expected.cost.total) ||
      !same(cost.price, expected.cost.price) ||
      cost.lines.length !== expected.cost.lines.length
    ) {
      problems.push(`${expected.name} doesn't match the old version.`);
    }
  }
  return problems;
}

function toPayload(data: ImportData) {
  const { settings } = data;
  return {
    settings: {
      hourly_rate: settings.hourlyRate, box: settings.box, energy: settings.energy,
      delivery: settings.delivery, markup: settings.markup, menu_title: settings.menuTitle,
    },
    ingredients: data.ingredients.map((item) => ({
      legacy_id: item.legacyId, name: item.name, price: item.price, amount: item.amount,
      unit: item.unit, note: item.note, checked_on: item.checkedOn,
    })),
    cakes: data.cakes.map((cake) => ({
      legacy_id: cake.legacyId, name: cake.name, type: cake.type, tin_cm: cake.tinCm,
      description: cake.description, weight_label: cake.weightLabel, on_menu: cake.onMenu,
      box: cake.box, energy: cake.energy, delivery: cake.delivery,
      labour_hours: cake.labourHours, markup: cake.markup, my_price: cake.myPrice,
      lines: cake.lines.map((line) => ({
        ingredient_legacy_id: line.ingredientLegacyId, amount: line.amount, unit: line.unit,
      })),
    })),
  };
}
```

- [ ] **Step 2: Run it and see it fail**

Run: `npm run test:db`
Expected: FAIL, because the function `import_legacy` can't be found.

- [ ] **Step 3: Write the database function**

`supabase/migrations/20261222000003_import_legacy.sql`:

```sql
-- Moves old Fofa data into the signed-in account in one transaction.
-- Rows whose legacy_id is already there are left alone, so running it twice is safe.
create function public.import_legacy(p_data jsonb)
returns jsonb
language plpgsql security invoker set search_path = ''
as $$
declare
  v_new_cakes uuid[];
  v_ingredients integer;
begin
  insert into public.settings (hourly_rate, box, energy, delivery, markup, menu_title)
  select s.hourly_rate, s.box, s.energy, s.delivery, s.markup, s.menu_title
  from jsonb_populate_record(null::public.settings, p_data -> 'settings') s
  on conflict (user_id) do nothing;

  insert into public.ingredients (legacy_id, name, price, amount, unit, note, checked_on)
  select i.legacy_id, i.name, i.price, i.amount, i.unit, i.note, i.checked_on
  from jsonb_populate_recordset(null::public.ingredients, p_data -> 'ingredients') i
  on conflict (user_id, legacy_id) do nothing;
  get diagnostics v_ingredients = row_count;

  with added as (
    insert into public.cakes (
      legacy_id, name, type, tin_cm, description, weight_label, on_menu,
      box, energy, delivery, labour_hours, markup, my_price, position
    )
    select c.legacy_id, c.name, c.type, c.tin_cm, c.description, c.weight_label, c.on_menu,
           c.box, c.energy, c.delivery, c.labour_hours, c.markup, c.my_price, r.ordinality
    from jsonb_array_elements(p_data -> 'cakes') with ordinality r
    cross join lateral jsonb_populate_record(null::public.cakes, r.value) c
    on conflict (user_id, legacy_id) do nothing
    returning id
  )
  select coalesce(array_agg(id), '{}') into v_new_cakes from added;

  insert into public.cake_ingredients (cake_id, ingredient_id, amount, unit, position)
  select k.id, i.id, (l.value ->> 'amount')::numeric, (l.value ->> 'unit')::public.unit, l.ordinality
  from jsonb_array_elements(p_data -> 'cakes') c
  join public.cakes k on k.legacy_id = c.value ->> 'legacy_id' and k.id = any (v_new_cakes)
  cross join lateral jsonb_array_elements(c.value -> 'lines') with ordinality l
  left join public.ingredients i on i.legacy_id = l.value ->> 'ingredient_legacy_id';

  return jsonb_build_object('cakes', cardinality(v_new_cakes), 'ingredients', v_ingredients);
end;
$$;
grant execute on function public.import_legacy(jsonb) to authenticated;
```

- [ ] **Step 4: Apply it and run all tests**

Run: `npx supabase db reset && npm run test:db && npm test && npm run typecheck`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add supabase src/import tests/db
git commit -m "Move old data into an account and check every price"
```

---

### Task 6: Minimal screens

**Files:**
- Create: `index.html`, `src/data/client.ts`, `src/app/main.tsx`, `src/app/app.css`, `src/app/App.tsx`, `src/app/MoveData.tsx`
- Modify: `.claude/launch.json`, `.claude/serve.js`

**Interfaces:**
- Consumes: everything above.
- Produces: a page that signs in, says when an account isn't allowed, lists cakes with prices, and moves old data from the phone or a file.

- [ ] **Step 1: Write the page**

`index.html`:

```html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="robots" content="noindex">
    <title>Fofa</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/app/main.tsx"></script>
  </body>
</html>
```

`src/data/client.ts`:

```ts
import { createClient } from '@supabase/supabase-js';

// Both values are meant to be public. Row-level security protects the data.
const url = import.meta.env.VITE_SUPABASE_URL ?? 'https://zytmudmnehjlmmahmlkj.supabase.co';
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? 'sb_publishable_lx-BUowcR7xpB92xlUKDOg_yG_6lLn9';

export const supabase = createClient(url, key);
```

`src/app/main.tsx`:

```tsx
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './app.css';

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
```

`src/app/app.css`:

```css
/* Plain on purpose. Phase 2 brings the real design. */
body { margin: 0; background: #fff; color: #3a0f22; font: 17px/1.5 system-ui, sans-serif; }
main { max-width: 560px; margin: 0 auto; padding: 24px 20px; }
button { min-height: 48px; padding: 0 20px; border: 0; border-radius: 24px; background: #b5174b; color: #fff; font: inherit; font-weight: 600; }
button:disabled { opacity: .6; }
input { display: block; margin-top: 8px; font: inherit; max-width: 100%; }
li { margin-block: 6px; }
[role='alert'] { color: #963403; }
```

`src/app/App.tsx`:

```tsx
import type { Session } from '@supabase/supabase-js';
import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../data/client';
import { isMember, loadWorkspace, type Workspace } from '../data/workspace';
import { costCake } from '../domain/cost';
import { eur } from '../domain/format';
import { MoveData } from './MoveData';

export function App() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((_event, next) => setSession(next));
    return () => data.subscription.unsubscribe();
  }, []);

  if (session === undefined) return <main><p>Loading…</p></main>;
  if (session === null) return <SignIn />;
  return <Account key={session.user.id} email={session.user.email ?? ''} />;
}

function SignIn() {
  const [failed, setFailed] = useState(false);
  const signIn = async () => {
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: window.location.origin },
    });
    setFailed(error !== null);
  };
  return (
    <main>
      <h1>Fofa</h1>
      <button type="button" onClick={signIn}>Sign in with Google</button>
      {failed && <p role="alert">Couldn’t open Google sign-in. Try again.</p>}
    </main>
  );
}

type State = { kind: 'loading' | 'private' | 'unreachable' } | { kind: 'ready'; workspace: Workspace };

function Account({ email }: { email: string }) {
  const [state, setState] = useState<State>({ kind: 'loading' });

  const load = useCallback(async () => {
    try {
      if (!(await isMember(supabase))) setState({ kind: 'private' });
      else setState({ kind: 'ready', workspace: await loadWorkspace(supabase) });
    } catch {
      setState({ kind: 'unreachable' });
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  return (
    <main>
      <h1>Fofa</h1>
      {state.kind === 'loading' && <p>Loading…</p>}
      {state.kind === 'private' && <p role="alert">This Fofa is private.</p>}
      {state.kind === 'unreachable' && (
        <p role="alert">Can’t reach Fofa right now. <button type="button" onClick={load}>Try again</button></p>
      )}
      {state.kind === 'ready' && (
        <>
          <CakeList workspace={state.workspace} />
          <MoveData onMoved={load} />
        </>
      )}
      <p>Signed in as {email}</p>
      <button type="button" onClick={() => supabase.auth.signOut()}>Sign out</button>
    </main>
  );
}

function CakeList({ workspace }: { workspace: Workspace }) {
  const ingredients = new Map(workspace.ingredients.map((item) => [item.id, item]));
  if (workspace.cakes.length === 0) return <p>No cakes in your account yet.</p>;
  return (
    <>
      <h2>Cakes</h2>
      <ul>
        {workspace.cakes.map((cake) => (
          <li key={cake.id}>
            {cake.name}: {eur(costCake(cake, (id) => ingredients.get(id), workspace.settings).price)}
          </li>
        ))}
      </ul>
    </>
  );
}
```

`src/app/MoveData.tsx`:

```tsx
import { useState, type ChangeEvent } from 'react';
import { supabase } from '../data/client';
import { isUntouchedSample, LEGACY_STORAGE_KEY, parseLegacy, type ImportData } from '../import/legacy';
import { moveToAccount, type MoveReport } from '../import/move';

/** Reads, and never changes, what the old app left on this phone. */
function findOldData(): ImportData | null {
  try {
    const json = localStorage.getItem(LEGACY_STORAGE_KEY);
    if (!json) return null;
    const data = parseLegacy(json);
    return isUntouchedSample(data) ? null : data;
  } catch {
    return null;
  }
}

const count = (data: ImportData) => `${data.cakes.length} cakes and ${data.ingredients.length} ingredients`;

export function MoveData({ onMoved }: { onMoved: () => Promise<void> }) {
  const [found, setFound] = useState(() => {
    const data = findOldData();
    return data && { data, where: 'on this phone' };
  });
  const [report, setReport] = useState<MoveReport | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const chooseFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setReport(null);
    setError('');
    try {
      setFound({ data: parseLegacy(await file.text()), where: 'in this file' });
    } catch (problem) {
      setFound(null);
      setError(problem instanceof Error ? problem.message : 'Couldn’t read that file.');
    }
  };

  const move = async (data: ImportData) => {
    setBusy(true);
    setError('');
    try {
      setReport(await moveToAccount(supabase, data));
      await onMoved();
    } catch {
      setError('Couldn’t finish moving. Check your connection and try again. Nothing will be added twice.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section>
      <h2>Move old data</h2>
      {found && !report && (
        <>
          <p>Found {count(found.data)} {found.where}.</p>
          <button type="button" disabled={busy} onClick={() => move(found.data)}>
            {busy ? 'Moving…' : 'Move to my account'}
          </button>
        </>
      )}
      {report && report.problems.length === 0 && <p>All {report.cakes} cakes moved, and every price matches.</p>}
      {report && report.problems.length > 0 && (
        <div role="alert">
          <p>Some things need checking:</p>
          <ul>{report.problems.map((problem) => <li key={problem}>{problem}</li>)}</ul>
        </div>
      )}
      {report && report.issues.length > 0 && (
        <>
          <p>These were already incomplete:</p>
          <ul>{report.issues.map((issue, index) => <li key={index}>{issue.where}: {issue.message}</li>)}</ul>
        </>
      )}
      <label>Or choose a backup file<input type="file" accept=".json,application/json" onChange={chooseFile} /></label>
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
```

- [ ] **Step 2: Add the dev server to `.claude/launch.json`**

Add this to `configurations`:

```json
{ "name": "fofa-next", "runtimeExecutable": "npm", "runtimeArgs": ["run", "dev"], "port": 5173 }
```

The old app moved, so point its preview at the new place. In `.claude/serve.js`:

```js
const ROOT = path.resolve(__dirname, '..', 'legacy');
```

- [ ] **Step 3: Check it builds and opens**

Run: `npm run build`
Expected: finishes without errors.

Open the `fofa-next` preview. Expected: "Fofa" and a "Sign in with Google" button, with no console errors. Signing in works only after task 7.

- [ ] **Step 4: Commit**

```bash
git add index.html src .claude/launch.json .claude/serve.js
git commit -m "Add minimal screens for signing in and moving data"
```

---

### Task 7: Set up the hosted project

Project: `zytmudmnehjlmmahmlkj` (`https://zytmudmnehjlmmahmlkj.supabase.co`).

**Interfaces:**
- Consumes: the migrations and the app from tasks 3 to 6.
- Produces: a hosted database with the same tables, Google sign-in, and a private preview link.

- [ ] **Step 1 (Owner): Reset the database password**

It was shared in a chat, so replace it: Supabase dashboard → Project Settings → Database → Reset database password. Keep the new one in a password manager. Never put it in a chat or a file.

- [ ] **Step 2 (Owner): Connect the command line**

Run these in your own terminal, in the project folder. The second one may ask for the new password.

```bash
npx supabase login
npx supabase link --project-ref zytmudmnehjlmmahmlkj
```

- [ ] **Step 3: Create the tables**

First check that the project is empty. In Supabase → SQL Editor:

```sql
select tablename from pg_tables where schemaname = 'public';
```

Expected: no rows. If there are any, stop and find out what they are.

```bash
npx supabase db push --remote --dry-run
```

Expected: lists exactly the three migrations. Then, with the owner's go-ahead:

```bash
npx supabase db push --remote
```

- [ ] **Step 4 (Owner): Set up Google sign-in**

1. In Google Cloud, create a project named "Fofa" and open Google Auth Platform.
2. Set the audience to External and leave it in testing. Add Oksana's Google address and your own as test users.
3. Create a client of type Web application. As the authorised redirect address, use
   `https://zytmudmnehjlmmahmlkj.supabase.co/auth/v1/callback`.
4. In Supabase → Authentication → Sign In / Providers, turn on Google and paste the client ID and secret there.
5. In the same place, keep "Confirm email" on, then turn **off** the Email provider, so Google is the only way in. Check that phone, anonymous sign-in and manual linking are off too.

Do this before step 5. If Email were on, someone could register an allowed address with a password before its owner signs in. Never run `supabase config push`: it would replace these settings with the local test settings.

- [ ] **Step 5 (Owner): Allow the two accounts**

In Supabase → SQL Editor, run this with the real addresses in lower case:

```sql
insert into private.members (email) values ('<oksana>'), ('<you>');
```

- [ ] **Step 6: Get the preview link**

The repo is public, so look for anything private **before** pushing:

```bash
git log -p main..rework -- . ':!package-lock.json' | grep -nEi 'sb_secret_|service_role_key=|postgres(ql)?://postgres\.|password *[:=]|[a-z0-9._%+-]+@(gmail|outlook|hotmail|icloud)\.' | grep -v '^[0-9]*:Author:'
git log --format='%an <%ae>' main..rework | sort -u
```

Expected: the first command finds only the local test address `postgres:postgres@127.0.0.1` or plan text, and nothing real. The second shows only `sandroleks`. Then:

```bash
git push -u origin rework
```

Vercel builds a preview. Copy its branch address, which looks like `https://fofa-cost-git-rework-<team>.vercel.app`.

- [ ] **Step 7 (Owner): Allow the app's addresses**

In Supabase → Authentication → URL Configuration:

- Site URL: `https://fofa-cost.vercel.app`
- Redirect URLs: the exact preview address from step 6, and `http://localhost:5173`

Use exact addresses, not `fofa-cost-*.vercel.app`: anyone can register a matching name on Vercel and receive the sign-in.

- [ ] **Step 8: Check access for real**

1. Sign in on the preview link with your own account. Expected: "No cakes in your account yet."
2. Sign in with a Google account that isn't in `private.members`. Add it as a Google test user first, or Google itself blocks it and the test proves nothing. Expected: "This Fofa is private."
3. In Supabase → Authentication → Sign In / Providers, turn off "Allow new users to sign up" once Oksana has signed in for the first time. Then try one more new Google account, also added as a test user, and write down what happens: Supabase's docs don't say whether this setting covers Google. If the person comes back to a plain sign-in screen, add a message for the error in the address.
4. Run the Security Advisor in the Supabase dashboard. Expected: no errors about these tables.
5. Run `scripts/check-access.sql` from task 8 in the SQL Editor. Expected: it finishes without an error. It stops with one if anyone has more access than they should. (On 2026-12-22, right after the tables were created, the same facts were checked with read-only queries and matched.)

---

### Task 8: Nightly backups that prove themselves

**Files (in a new private repo, `sandroleks/fofa-backups`):**
- Create: `.github/workflows/backup.yml`, `README.md`, and in `scripts/`: `copy.sh`, `count-rows.sh`, `before-schema.sql`, `restore.sh`, `check-access.sql`, `compare.sh`

**Interfaces:**
- Consumes: the hosted database from task 7.
- Produces: `backup/roles.sql`, `backup/schema.sql` and `backup/data.sql`, updated nightly.

- [ ] **Step 1: Create the private repo, after the owner agrees**

```bash
GH_TOKEN=$(gh auth token --user sandroleks) gh repo create sandroleks/fofa-backups --private
GH_TOKEN=$(gh auth token --user sandroleks) gh repo view sandroleks/fofa-backups --json visibility
```

Expected: `"visibility":"PRIVATE"`. Stop if it is anything else. Clone it **outside** the `fofa-cakes` folder, and set `user.name` and `user.email` in it to the `sandroleks` identity.

- [ ] **Step 2: Add the files**

These scripts were rehearsed on 2026-12-22: a copy of the local test database was restored into a separate empty one. Every row arrived, no sign-in token was in the copy, and `check-access.sql` stopped the restore when a rule was loosened on purpose. The GitHub job itself hasn't run yet.

`scripts/copy.sh`:

```bash
#!/usr/bin/env bash
# Usage: copy.sh [--remote=<database address>]
# Copies the database into backup/. Without an address it copies the local one.
set -euo pipefail
mkdir -p backup

supabase db dump "$@" --role-only -f backup/roles.sql
# The CLI may leave a temporary login role behind. A new project can't recreate it.
sed -i.bak '/cli_login_/d' backup/roles.sql && rm backup/roles.sql.bak

supabase db dump "$@" -f backup/schema.sql

# Sessions and sign-in tokens must not end up in git history. Leaving them out
# only means that everyone signs in again after a restore.
supabase db dump "$@" --data-only --use-copy -f backup/data.sql \
  -x auth.sessions -x auth.refresh_tokens -x auth.mfa_amr_claims \
  -x auth.flow_state -x auth.one_time_tokens -x auth.audit_log_entries \
  -x storage.buckets_vectors -x storage.vector_indexes
```

`scripts/count-rows.sh`:

```bash
#!/usr/bin/env bash
# Usage: count-rows.sh data.sql schema table
# Counts the rows of one table inside a "COPY" style data dump.
set -euo pipefail
awk -v start="COPY \"$2\".\"$3\" " '
  index($0, start) == 1 { inside = 1; next }
  inside && $0 == "\\." { inside = 0 }
  inside { rows++ }
  END { print rows + 0 }
' "$1"
```

`scripts/before-schema.sql`:

```sql
-- New Supabase projects may give every new table and function to everyone.
-- Switch that off first, as the first migration in fofa-cakes does.
alter default privileges for role postgres in schema public
  revoke all on tables from anon, authenticated, service_role;
alter default privileges for role postgres
  revoke execute on functions from public;
alter default privileges for role postgres in schema public
  revoke execute on functions from anon, authenticated, service_role;
```

`scripts/restore.sh`:

```bash
#!/usr/bin/env bash
# Usage: restore.sh <database address>
# Restores backup/ into a NEW, empty Supabase project. All or nothing.
set -euo pipefail
psql --dbname "$1" --quiet --single-transaction --variable ON_ERROR_STOP=1 \
  --file backup/roles.sql \
  --file scripts/before-schema.sql \
  --file backup/schema.sql \
  --command 'set session_replication_role = replica' \
  --file backup/data.sql \
  --command 'set session_replication_role = default' \
  --file scripts/check-access.sql
```

`scripts/check-access.sql`:

```sql
-- Stops the restore if the copy is less private than the original.
do $$
declare
  found text;
begin
  -- Reads the permissions themselves. The information_schema views hide
  -- whatever the current login isn't part of, so they could pass by accident.
  select string_agg(format('%s can %s %s', g.who, g.privilege, g.name), ', ') into found
  from (
    select coalesce(r.rolname, 'everyone') as who, a.privilege_type as privilege, c.relname as name
    from pg_class c
    cross join lateral aclexplode(c.relacl) a
    left join pg_roles r on r.oid = a.grantee
    where c.relkind in ('r', 'v', 'm', 'p')
      and c.relnamespace in ('public'::regnamespace, 'private'::regnamespace)
  ) g
  where g.who <> 'postgres' and not (
    g.who = 'authenticated' and (
      (g.name in ('settings', 'ingredients', 'cakes') and g.privilege in ('SELECT', 'INSERT', 'UPDATE'))
      or (g.name = 'cake_ingredients' and g.privilege in ('SELECT', 'INSERT', 'DELETE'))
    )
  );
  if found is not null then raise exception 'Too much access: %', found; end if;

  select string_agg(p.oid::regprocedure::text, ', ') into found
  from pg_proc p
  where p.pronamespace in ('public'::regnamespace, 'private'::regnamespace)
    and has_function_privilege('anon', p.oid, 'execute');
  if found is not null then raise exception 'Anyone can run: %', found; end if;

  select string_agg(c.relname, ', ') into found
  from pg_class c
  where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
    and (not c.relrowsecurity or not exists (select 1 from pg_policy where polrelid = c.oid));
  if found is not null then raise exception 'Not protected by row-level security: %', found; end if;
end;
$$;
```

`scripts/compare.sh`:

```bash
#!/usr/bin/env bash
# Usage: compare.sh <restored database address>
# Checks that every row in the backup arrived, and that there are cakes and members.
set -euo pipefail
cd "$(dirname "$0")/.."
for table in public.settings public.ingredients public.cakes public.cake_ingredients \
             private.members auth.users auth.identities; do
  expected=$(scripts/count-rows.sh backup/data.sql "${table%.*}" "${table#*.}")
  actual=$(psql --dbname "$1" -Atc "select count(*) from $table")
  echo "$table: $actual of $expected"
  test "$actual" = "$expected"
done
```

`.github/workflows/backup.yml`:

```yaml
name: Nightly backup

on:
  workflow_dispatch:
  schedule:
    - cron: '17 3 * * *'

concurrency: backup

jobs:
  backup:
    runs-on: ubuntu-latest
    timeout-minutes: 25
    permissions:
      contents: write
    steps:
      - uses: actions/checkout@v5

      - uses: supabase/setup-cli@v1
        with:
          version: 3.7.0

      - name: Copy the database
        env:
          DB_URL: ${{ secrets.SUPABASE_DB_URL }}
        run: scripts/copy.sh --remote="$DB_URL"

      - name: Refuse a copy without cakes or members
        run: |
          test "$(scripts/count-rows.sh backup/data.sql public cakes)" -gt 0
          test "$(scripts/count-rows.sh backup/data.sql private members)" -gt 0

      - name: Keep the copy
        run: |
          git config user.name fofa-backup
          git config user.email fofa-backup@users.noreply.github.com
          git add backup
          git diff --cached --quiet || git commit -m "Backup $(date -u +%F)"
          git push

      - name: Restore it into an empty database and compare
        env:
          LOCAL_DB: postgresql://postgres:postgres@127.0.0.1:54322/postgres
        run: |
          mkdir -p "$RUNNER_TEMP/restore-check"
          supabase init --yes --workdir "$RUNNER_TEMP/restore-check"
          supabase db start --workdir "$RUNNER_TEMP/restore-check"
          scripts/restore.sh "$LOCAL_DB"
          scripts/compare.sh "$LOCAL_DB"
```

`README.md`:

````markdown
# Fofa backups

Every night this repo saves a copy of Oksana's Fofa data in `backup/`, then
restores it into an empty database to prove that it works. Older copies are in
the git history of `backup/`. If a night fails, GitHub emails the repo owner.

Keep this repo private: the copies contain her recipes, prices and email address.

## Restore

1. Create a new Supabase project.
2. In the project, open **Connect** and copy the **Session pooler** address.
3. For an older copy, find its commit with `git log -- backup` and run
   `git checkout <commit> -- backup`.
4. In this repo, run both with the address in place of `<address>`:

   ```bash
   scripts/restore.sh "<address>"
   scripts/compare.sh "<address>"
   ```

   The first one changes nothing if any part fails. The second must show the
   same number twice on every line.
5. In the `fofa-cakes` repo, tell the Supabase command line that the tables exist:

   ```bash
   npx supabase link --project-ref <new project>
   npx supabase migration repair --remote --status applied 20261222000001 20261222000002 20261222000003
   ```

   Add any later migrations to that list.
6. Set up sign-in again in the new project's dashboard: Google on with its client
   ID and secret, Email off, new sign-ups off, the Site URL and the redirect
   addresses. In Google Cloud, add the new project's callback address.
7. Put the new project's address and publishable key in `src/data/client.ts` in
   `fofa-cakes`, and update the `SUPABASE_DB_URL` secret in this repo.

Everyone has to sign in again after a restore.
````

```bash
chmod +x scripts/*.sh
git add -A && git commit -m "Back up Fofa every night and test each copy" && git push -u origin main
```

- [ ] **Step 3 (Owner): Add the database address as a secret**

In Supabase, open Connect and copy the **Session pooler** address. GitHub's machines can't use the direct one. Put your new password in it, then paste it in `fofa-backups` → Settings → Secrets and variables → Actions → New repository secret, named `SUPABASE_DB_URL`.

- [ ] **Step 4: Check that an empty copy is refused**

If nobody has moved any data yet, start the job by hand:

```bash
GH_TOKEN=$(gh auth token --user sandroleks) gh workflow run backup.yml -R sandroleks/fofa-backups
GH_TOKEN=$(gh auth token --user sandroleks) gh run watch -R sandroleks/fofa-backups
```

Expected: FAIL at "Refuse a copy without cakes or members". Check that GitHub emailed the owner.

- [ ] **Step 5: Check a real copy**

After task 9, step 2, run the same two commands again.
Expected: PASS, and the last step prints the same number twice for each table. Then open `backup/data.sql` and check that it has no rows for `auth.sessions` or `auth.refresh_tokens`.

---

### Task 9: Prove it with the real data

**Files:**
- Create locally, never committed: `private/export.json`

- [ ] **Step 1: Test the real export on this computer**

**Owner:** on Oksana's phone, open the live app → Settings → Export, and save the file as `private/export.json`.

```bash
git check-ignore private/export.json   # must print the path
npm test && npm run test:db
```

Expected: PASS with nothing skipped. If a price differs, stop and fix the cause before going on.

- [ ] **Step 2 (Owner): Move it into your own test account**

On the preview link, signed in as **yourself, not Oksana**, choose the export under "Move old data" and move it.
Expected: "All … cakes moved, and every price matches", plus a list of anything that was already incomplete.

Don't move data into Oksana's account yet. She keeps working in the old app until phase 3, and a later move doesn't replace what is already there.

Your account now holds a copy of her data. Delete it before phase 3 (Supabase → Authentication → Users → your account → Delete), so that the nightly check for cakes can only be satisfied by her own.

- [ ] **Step 3: Finish the backup check**

Do task 8, step 5.

- [ ] **Step 4: Close phase 1**

- [ ] `npm test`, `npm run test:db`, `npm run typecheck` and `npm run build` all pass.
- [ ] A real export was moved, and every price matches.
- [ ] A backup was made and restored, with matching row counts.
- [ ] An account that isn't on the list sees nothing.
- [ ] The live app at `fofa-cost.vercel.app` is unchanged.
- [ ] The private-data search from task 7, step 6, still finds nothing real.
