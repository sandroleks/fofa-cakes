# Fofa rework: safe data and a new design

Date: 2026-12-22
Status: draft for review

## Why

Fofa works, but all of Oksana's cakes and prices live in one browser on one
phone. Losing the phone or clearing Chrome's data erases them. The app is also
hard to read, slow for entering recipes, and makes pricing harder to understand
than it needs to be.

The rework succeeds when:

1. Losing the phone loses nothing. She signs in on another device and everything
   is there.
2. Every existing cake costs the same, to the cent, in the new app.
3. She can enter a five-ingredient recipe without leaving the recipe screen.
4. On any cake she can see at a glance what to charge and what she keeps.

## Decisions already made

| Topic | Decision |
|---|---|
| Features | The same as today: cakes, costs and prices, pantry, tickets, menu posters |
| User | Oksana only, signing in with Google |
| Device | Android phone first; computer layout adapted from it |
| Offline | Look things up offline; saving needs a connection |
| Backend | Supabase free plan, plus our own nightly backup |
| App | React and TypeScript, hosted on Vercel |
| Style | "Glaze": light pink and berry on white |
| Language | English |

Not in this version: customers and orders, a public menu page, other users,
editing offline, dark theme, reordering cakes by hand.

## Architecture

The browser app talks directly to Supabase. There is no server of our own.

```
React app (Vercel)  ──►  Supabase Auth (Google)
                    ──►  Postgres, protected by row-level security
Private backup repo ──►  nightly copy of the database
```

- **Build:** Vite, React, TypeScript, installable as an app on Android.
- **Data loading:** TanStack Query, with its cache kept in IndexedDB so the last
  loaded data can be read offline.
- **Keys:** the app ships only the Supabase publishable key. `fofa-cakes` is a
  public repo, so secret keys, database passwords, Oksana's email address and
  her export file never go in it.

### Parts of the app

| Part | Does | Depends on |
|---|---|---|
| `domain/` | Units, cost and price maths, rounding, number formats. Pure functions | Nothing |
| `data/` | Reads and writes Supabase, offline cache, unsaved drafts | `domain/` types |
| `import/` | Converts old Fofa data into the new shape | `domain/`, `data/` |
| `artwork/` | Draws menu posters and tickets | `domain/` formats |
| `ui/` | Shared buttons, fields, sheets, navigation | Style tokens |
| `screens/` | Cakes, Cake, Edit cake, Pantry, Menu, Settings | All of the above |

`domain/` and `artwork/` are ported from today's `units.js`, `costing.js`,
`format.js`, `menu.js` and `ticket.js`, not rewritten.

## Data

Every table has `id` (uuid), `user_id`, `created_at` and `updated_at`. Money and
amounts are `numeric`, never floating point.

- **settings** (one row per user): `hourly_rate`, `box`, `energy`, `delivery`,
  `markup`, `menu_title`
- **ingredients:** `name`, `price`, `amount`, `unit`, `note`, `checked_on`,
  `deleted_at`, `legacy_id`
- **cakes:** `name`, `type`, `tin_cm`, `description`, `weight_label`, `on_menu`,
  `box`, `energy`, `delivery`, `labour_hours`, `markup`, `my_price`, `position`,
  `version`, `deleted_at`, `legacy_id`
- **cake_ingredients:** `cake_id`, `ingredient_id`, `amount`, `unit`, `position`

Rules enforced by the database:

- `unit` is one of g, kg, ml, L or piece. `type` is cheesecake, cake or dessert.
- Prices and costs are zero or more. Package amounts, recipe amounts and
  `my_price` (when set) are above zero.
- `legacy_id` is unique per user, so running an import twice adds nothing twice.
- A recipe row can only point to a cake and an ingredient of the same user.

`my_price` empty means "use the suggested price".

Old data can be incomplete: a recipe row with no amount or a removed ingredient,
or a pantry item with no package amount. To keep it, `cake_ingredients.amount`,
`cake_ingredients.ingredient_id` and `ingredients.amount` may be empty, but amounts
are never zero or negative. The import turns invalid amounts and a zero `my_price`
into empty values and lists each one for her to complete. Nothing is dropped
silently. The app itself won't save a cake or ingredient with these gaps.

### Saving a cake

One database function, `save_cake`, writes the cake and its ingredients in a
single transaction: everything is saved or nothing is.

The app sends the `version` it loaded. If the cake has since changed on another
device, the save is refused, and she chooses **Keep my version** or
**Use the other version**. Her typing is not lost either way until she chooses.

### Deleting

Deleting sets `deleted_at`. An Undo message appears at once, and Settings →
Recently deleted lists items from the last 30 days with a Restore button. This
version never erases rows permanently.

Deleting an ingredient that cakes use names those cakes first. The cakes keep
working at its last known price and mark the row "Not in your pantry". This
replaces today's behaviour, where those cakes stop costing correctly.

### Access

- Row-level security is on for every table, for reads and writes.
- A row is reachable only when `user_id` is the signed-in user **and** their
  Google email is in a private `members` table, which the owner fills in from the
  Supabase dashboard and the app can't read or change. Someone else who signs in
  with Google sees "This Fofa is private" and can store nothing.
- After Oksana's first sign-in, new sign-ups are turned off in Supabase.
  Supabase's docs don't say whether that setting covers Google sign-ins, so the
  `members` check is what we rely on, and we test it with a second account.

### Backups

- A scheduled GitHub Action in a new **private** repo, `sandroleks/fofa-backups`,
  exports the database every night and commits it. Git history keeps every copy.
- The database connection details are stored as a secret in that repo only.
- The job fails loudly if the export is empty or has no cakes, and GitHub emails
  the repo owner when it fails.
- The same job restores each copy into an empty database and compares the number
  of rows, so every backup is tested, not just one. The steps for a real restore
  are written down in the private repo.
- Settings also keeps an Export button, so Oksana can save her own copy.

The free plan pauses a project after a week without activity. If that happens the
app says "Can't reach Fofa right now", still shows cached data,
and the project is restarted from the Supabase dashboard. We don't count on the
nightly backup to prevent a pause.

## Moving Oksana's data

The new app goes live at the same address, `fofa-cost.vercel.app`, so it can read
what the old app stored on her phone.

1. On first sign-in the app finds the old data and says, for example,
   "Found 12 cakes and 30 ingredients on this phone."
2. She taps **Move to my account**.
3. The app saves everything, reads it back, and compares counts and the price of
   every cake with the old calculation.
4. It shows "All 12 cakes moved", or lists exactly what needs attention.

A new account starts empty, and the offer doesn't appear if the phone holds only the
built-in sample data. The old copy on the phone is never deleted or changed. An export file can be
imported the same way, for testing and as a fallback.

## Screens

Bottom navigation on a phone: **Cakes, Pantry, Menu**. Settings opens from the
top right. From 1024 px wide, navigation moves to the left side, and the cake
list sits beside the open cake.

**Cakes.** Name, price, and "You keep 24,45 €" or "You lose 1,20 €". Search
appears once there are more than eight cakes. Tapping a cake opens it. A cake
that can't be costed says what is missing instead of showing a price.

**Cake.** Answers one question: "What will you charge?"

- The field starts at the suggested price: total cost plus her markup.
  Typing another number makes it her price; **Use this**, or clearing the field,
  goes back to suggested.
- Below it, one bar splits the price into "It costs you" and "You keep", then the
  costs are listed: ingredients, box and energy, delivery, her time.
- "You keep" is the price minus all costs. Her time is already counted as a cost,
  and the screen says so.
- A price below cost shows "You lose", in words and in the loss colour.
- Price changes save when she leaves the field, with Undo.
- Buttons: **Edit recipe** and **Ticket**. Scale, Duplicate and Delete are under
  More.

**Edit cake.** Name, type and tin size, then ingredients.

- Type part of a name, pick the ingredient, type the amount, press Enter, and the
  search is ready for the next one.
- If nothing matches, **Add "flour" to the pantry** opens a short form over the
  recipe and returns with the ingredient added.
- Box, energy, delivery, her hours and markup are in a "Costs for this cake"
  section, filled in from Settings.
- **Save** and **Cancel** work as they do now. Cancel after changes offers Undo.

**Pantry.** Search, name, what she paid, and the price per kg, litre or piece.
After a price change it lists which cakes changed and by how much, as today.

**Menu.** Choose cakes, edit the weight and description, then create, save and
share posters. The poster artwork stays the same.

**Ticket.** Today's ticket tells her to send it to the customer, yet it shows her
costs, profit and margin. The new ticket keeps the artwork but shows only the
cake name, tin size, weight, description, date and price.

**Settings.** Default costs and markup, Recently deleted, Export, Import, Sign
out. "Reset all data" is removed.

## Style

Reference: style A on the "Fofa style directions" canvas.

| Role | Colour | Contrast |
|---|---|---|
| Page | `#FFFFFF` | |
| Pink areas | `#FFE6EC` | |
| Pale pink fills | `#FFF2F5` | |
| Lines | `#F3DFE4` | |
| Cost part of the price bar | `#FFB3C4` | |
| Text | `#3A0F22` | 14.0 on pink |
| Secondary text | `#704A59` | 7.5 on white |
| Buttons and links | `#B5174B` | 6.6 with white |
| You keep | `#2A6B3A` | 6.4 on white |
| You lose, errors | `#963403` | 7.5 on white |

- **Fonts:** DM Serif Display for page and cake titles only; Figtree for
  everything else, numbers included.
- **Sizes:** main text 17 px, nothing below 14 px, prices 22 px or larger.
- **Touch targets:** at least 44 px, main buttons 52 px.
- Colour never carries meaning alone: "keep" and "lose" are always written out.

`docs/design-system.md` is replaced with these rules when the new app ships.

## When something goes wrong

| Situation | What she sees |
|---|---|
| No connection | "You're offline. You can look things up." Save is unavailable |
| Connection drops while saving | "Not saved yet", with Try again; her changes stay on the phone |
| App closed during an edit | "You have unsaved changes to Lemon cake", with Continue or Discard |
| Sign-in expired | Sign in again, then return to the same edit |
| Changed on another device | Choose between the two versions |
| Supabase paused or down | "Can't reach Fofa right now", with cached data still readable |

Unsaved edits are kept in IndexedDB, one per cake. Signing out clears cached data
and warns first if there are unsaved edits.

## Testing

- **Money:** every calculation gets the same inputs in the old and new code, and
  results must match to the cent. Fixtures cover the sample data, mixed units,
  zero values, manual prices and scaling. Real export data is tested locally and
  never committed.
- **Access:** automated tests with two accounts confirm that one can't read or
  change the other's rows, and that a non-member can't store anything.
- **Saving:** a failed ingredient row leaves the stored cake unchanged; an
  outdated version is refused.
- **Import:** counts and prices match, and a second run adds nothing.
- **Screens:** browser tests for sign-in state, creating a cake, pricing it,
  scaling, deleting and restoring, and offline reading, at 360, 390 and 1280 px.
- **Real phone:** Oksana's phone, or a similar Android phone, before switching.

## Order of work

Each phase gets its own implementation plan. The live app stays untouched until
phase 3; work happens on a branch with Vercel preview links.

1. **Data.** Project setup, `domain/` with parity tests, database, access rules,
   sign-in, `save_cake`, import and backups.
   *Done when* a real export is imported, every price matches, and a backup has
   been restored successfully.
2. **Screens.** Shared UI, then Cakes, Cake, Edit cake, Pantry, Menu, Ticket and
   Settings, offline reading and drafts.
   *Done when* everything she does today works on the preview link on a phone.
3. **Switch-over.** Oksana exports a fresh backup, the new app replaces the old
   one at the same address, and she moves her data across.
   *Done when* all her cakes show the right prices in the new app and the next
   nightly backup contains them. The old version can be redeployed from Vercel
   if something is wrong, and her phone still holds the old data. Anything she
   changes in the new app before a rollback stays in Supabase, but the old version
   won't show it.

Until phase 3 her work is still only on her phone, so she should export a backup
now and again after any big change.

## Needed from the owner

- A Supabase project.
- A Google Cloud project with a web sign-in client.
- Oksana's Google email address, entered directly in Supabase.
- The private `sandroleks/fofa-backups` repo.
- A recent export from Oksana's phone.
