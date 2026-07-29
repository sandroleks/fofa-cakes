# Cake editor: two tabs, and one container scale

Date: 2026-07-29

## Problem

Two problems, found by walking every view at 320 / 375 / 768 / 920 / 1280.

**The cake editor is too long.** 3224px at 375px wide — four full screens for a
five-ingredient recipe, about six for twelve. Eight stacked sections, one of
which (Menu card, added in the uncommitted Menu work) sits in slot three: the
highest-attention position in the page, holding the least-used content.

**Nothing agrees on width.** The topbar and tabs are 760px, the list views are
760px, Settings is 560px, and the recipe editor is 1080px. On a 1280px desktop
the brand mark and the settings gear float 165px inside the editor's own content
edge. Under that sit a dozen smaller divergences: two back-navigation
components, two heading systems used at the same level, labels that repeat their
section's title, single fields stretched to 780px.

## Shape

Split the editor into two tabs — **Recipe** and **Price** — and move the Menu
card fields out of the editor entirely, into the Menu tab where they are
consumed.

Two tabs rather than four (the first instinct was Details / Ingredients / Cost /
Menu) because the halves come out nearly equal in weight, ~1350px each on a
phone. Equal weight is the condition that makes tabs work instead of fight the
user: a Details tab holding only name and tin size would be too thin to earn its
place, and a Cost tab absorbing four of eight sections would not have
rebalanced anything.

Tabs split the ingredient total from the markup slider, which is the pattern's
real cost. The summary panel absorbs it: it shows ingredient cost *and* final
price at all times, on both tabs, so tuning markup never hides what it acts on.

## Editor chrome

```
←  Basque cheesecake                    [🎫]     ← sticky
   ┌─────────────┬─────────────┐
   │   Recipe    │    Price    │                ← sticky
   └─────────────┴─────────────┘
```

The back button becomes icon-only (44px, `aria-label="Back to all cakes"`) and
the cake name moves into the sticky bar as truncated text, so the current cake
is identified on both tabs. The editable name field becomes the first thing on
the Recipe tab — renaming is a Recipe-tab action, like tin size.

Head and tabs are one sticky block, ~100px on a phone. To pay for the extra
40px, **Ticket appears exactly once per breakpoint**: icon-only in the head
below 900px, labelled in the summary sidebar at 900px and up. This also removes
the existing duplicate, where both were visible at once on desktop.

The tab control reuses the existing `.segbtns` component from the Scale sheet —
deliberately not the pink pill style of the top-level Cakes / Pantry / Menu bar,
so two tab bars never read as the same scope.

## Tab contents

**Recipe** — name field · tin size + Scale/Duplicate · Ingredients (lines, add
button, cost share bar) · Delete cake

**Price** — Extra costs · Labour · Markup · Your price

The editor opens on Recipe every time; the choice is not remembered. For a
two-tab switch, predictable beats clever.

The summary panel is unchanged and present on both tabs: bottom sheet below
900px, sticky sidebar above.

## Menu card moves to the Menu tab

Each Menu tab row becomes tappable like a cake list row. The body expands in
place to reveal Weight and Description; the switch stays its own target.

```
Basque cheesecake              1,2 kg · 64,89 €    (•—)
Burnt top, creamy centre, barely set.
  ▾ Weight       [1,2 kg              ]
    Description  [Burnt top, creamy…  ]
```

Expand-in-place rather than a sheet, because the real job is batch: switch on
five cakes, then fill in five weights in one pass. Six sheet open/close cycles
would be worse than one scroll.

A cake switched on with no weight or description shows an **"Add weight and
description"** prompt in the row. That is what replaces discoverability now
that the fields have left the editor.

**Deliberate loss:** the editor no longer says whether a cake is on the menu.
Restoring that in the editor would re-import the clutter just removed, so
instead the cake list row gets a subtle "On menu" badge, reusing the existing
`.cake__badges` slot. The information lands where all cakes are being scanned
anyway.

**Also fixed here:** the poster title is a module variable and is lost on
reload (`menu-tab.js`). It moves into the store as `settings.menuTitle`. The
doubled "Poster title" / "Title on the card" labelling collapses to one.

## Consistency fixes

- **One container scale.** `--col: 760px` for list views and the editor's main
  column; `--col-wide: 1080px` only for the editor's two-column grid. The
  topbar adopts the width of the view below it, so the brand stops floating
  inside the editor's content edge.
- **One back-nav component.** Settings adopts the editor's sticky head.
  `.backbar` is removed.
- **One heading system.** `.sectitle` for sections; `.card__title` only for
  cards genuinely nested inside a section. The Menu tab stops using both at the
  same level.
- Single fields get `max-width: 22ch`, so "1,2 kg" stops sitting in a 780px box.
- Menu-tab fields wrapped in `.fieldgrid` — fixes the hint/label collision
  where "Free text — shown on the Instagram menu." touched the "Description"
  label.
- Summary panel gets `scrollbar-gutter: stable`, so the € stops being clipped
  on the right edge when expanded on a phone.
- Summary panel's sticky `top` derives from the measured head height instead of
  the hardcoded `112px`.
- `.markuprow` labels above, like every other field in the app.
- `.wrap` bottom padding drops to 32px at breakpoints and views with no summary
  panel (currently reserves 132px everywhere).
- Share palette: `#D98BA0` is replaced, so no two segments read as the same
  pink at five or more ingredients.
- `textarea { resize: none }` with auto-grow, instead of a native resize handle
  inside a rounded field.

## Out of scope

- Denser ingredient rows. Each line is its own ~148px card; halving that is a
  real win but it is an independent change and the tab split does not depend on
  it.
- Inline actions on Pantry rows. Cake rows have four, Pantry rows have none, and
  deleting an ingredient requires opening its edit sheet. Worth revisiting, not
  part of this.
