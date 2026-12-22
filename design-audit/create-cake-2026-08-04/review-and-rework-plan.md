# Create cake: UX audit and rework plan

Date: 2026-08-04

## Audit scope

The current flow from the Cakes list through creation, recipe entry, pricing, exit, and reload was reviewed at phone and desktop widths. The product stores data on the current device and writes each edit immediately.

User goal: create and price a cake, then explicitly choose whether to save or cancel the work.

## Overall verdict

The underlying calculator is capable, and splitting Recipe from Price is directionally sound. The experience feels difficult because editing has no clear beginning or end: a tap on **Add a cake** immediately creates a permanent cake, every keystroke saves silently, and the back arrow is effectively the completion action. Visual density and equally prominent secondary actions make that uncertainty worse.

The recommendation is to **remove autosave from the editor**. Work against a temporary copy, then expose only two outcomes: **Save** commits the complete cake; **Cancel** discards the session. No drafts, save indicators, or background persistence states are needed.

## Captured flow

### Step 1 — Cakes list: healthy entry, busy actions

![Cakes list](01-cakes-list.png)

- Strength: **Add a cake** is easy to find.
- Risk: four actions compete on each card. Duplicate, Scale, Ticket, and Delete are too prominent for a scanning view.

### Step 2 — New cake editor: understandable sections, no explicit outcome

![Empty new cake editor](02-new-cake-empty.png)

- Strength: Recipe and Price reduce the height of the editor compared with one long form.
- Strength: the cost summary updates immediately and uses familiar business terms.
- Critical risk: entering the editor has already created and saved the cake, but the screen offers neither Save nor Cancel.
- Critical risk: a blank cake starts with labour, packaging, energy, markup, a calculated price, and menu visibility. It therefore looks commercially ready before a recipe exists.
- Risk: the name relies on a placeholder rather than a persistent visible label.
- Risk: Scale and Duplicate sit beside core setup fields and read as part of the creation task.
- Risk: **Add ingredient** silently preselects the first pantry item. The user should make that choice explicitly.

### Step 3 — Price: powerful controls, muddy decision model

![Price tab](03-price-tab.png)

- Strength: cost, profit, and margin recalculate without extra work.
- Risk: inherited defaults and cake-specific overrides are mixed in one large form. “From Settings” appears after the values instead of clarifying their origin at the control level.
- Risk: Markup and “Set it by hand” are presented as independent inputs even though the manual price replaces the calculated result.
- Risk: the page shows output, inputs, and a separate summary sheet at the same time, creating repeated information and visual noise.
- Risk: there is no primary Save action to conclude the flow or Cancel action to discard it.

### Step 4 — Filled desktop editor: useful summary, weak hierarchy

![Desktop editor](04-desktop-editor.png)

- Strength: the persistent summary is genuinely helpful on desktop.
- Strength: wide and narrow layouts preserve the same core model.
- Risk: the cake name appears in both the sticky header and as a very large editable title. Repetition consumes attention without adding meaning.
- Risk: rounded cards, pill tabs, pill buttons, sticky chrome, and a raised summary all compete as foreground surfaces. The result feels assembled from components rather than organized around the task.

### Step 5 — Exit and reload: persistence works, but conflicts with the intended model

![Autosaved cake on the list](05-autosaved-cake-list.png)

- Confirmed behavior: the cake persists after returning to the list and reloading, even though the user never explicitly saved it.
- Critical risk: persistence failures are swallowed by the data layer. Save must succeed before the editor closes.
- Critical risk: the new cake is placed on the menu by default, even when it is incomplete.

## Recommended experience

### 1. Use a strict Save or Cancel model

- **Add a cake** opens a clean editor backed by a temporary working copy. Nothing is added to the Cakes list yet.
- Opening an existing cake also creates a working copy. Live calculations use that copy, but stored data remains untouched.
- **Save** validates and commits the entire cake in one operation, then returns to the Cakes list.
- **Cancel** discards every change from the current editing session and returns immediately. It does not show a confirmation dialog.
- Remove the back arrow from the editor so there is no third, ambiguous exit action.
- Save stays on the editor if writing to device storage fails and shows one direct error with a Retry action. This is an error condition, not a persistent status system.
- A new cake is not included on the menu automatically. Menu inclusion remains an explicit action in the Menu area.

Minimum requirement for Save: a cake name and at least one valid ingredient amount. On Save, show errors beside the relevant fields and move the viewport to the first problem.

### 2. Simplify the information architecture

Keep two tabs because cake editing is nonlinear and users will revisit both:

**Recipe**

1. Basics: Name, type, tin size.
2. Ingredients: explicit ingredient choice, amount, unit, line cost.
3. A compact recipe subtotal and any unresolved issues.

**Pricing**

1. Cost assumptions: ingredients, packaging, energy, delivery, labour.
2. Pricing method: **Calculated with markup** or **Set my own price**.
3. Final summary: price, profit, and margin.

Move Scale and Duplicate into a compact More menu. Keep Delete at the bottom or in the same menu with destructive styling.

### 3. Make the responsive behavior deliberate

**Desktop, 900 px and wider**

- Use a two-column editor: the active Recipe or Pricing form on the left and a sticky summary on the right.
- Keep a single sticky editor header above both columns: page title on the left, Cancel and primary Save on the right.
- Keep Recipe and Pricing tabs directly below the title, aligned with the form column.
- Reduce the summary to total cost, price, profit, and margin; show the detailed breakdown only on the Pricing tab.

**Mobile, below 900 px**

- Use a single column with a sticky header: Cancel on the left, short page title in the centre, Save on the right.
- Keep the Recipe and Pricing tabs attached beneath that header so actions remain visible while scrolling.
- Remove the fixed bottom summary sheet. It competes with the keyboard, covers content, and creates a second interactive layer.
- Show ingredient subtotal inside Recipe. Show the complete cost and price summary inline at the bottom of Pricing.
- Collapse Scale and Duplicate into a More menu so they do not crowd the first screen.

At all widths, switching tabs changes only the working copy and never saves. Save and Cancel remain visible and behave identically on phone and desktop.

### 4. Clean up the visual system

- Use one primary surface per section; remove card-inside-card effects.
- Reserve the caramel filled button for Save and the main in-section action such as Add ingredient.
- Use simple text or icon controls for secondary actions.
- Reduce the editable cake title size and add a persistent **Cake name** label.
- Keep the serif for page identity and outcomes; use the sans-serif for controls and supporting hierarchy.
- Standardize spacing on an 8 px rhythm and reduce section gaps after the first screen.
- Use pills only for true segmented choices. Avoid making navigation and actions all look like pills.

## Delivery plan

### Phase 1 — Save and Cancel rules

- Define the temporary working-copy boundary for new and existing cakes.
- Define Save validation, Cancel discard, storage failure, and menu visibility behavior.
- Confirm that no editor field writes to the store before Save.

Acceptance: Cancel leaves stored data unchanged; Save writes all valid changes once and returns to the list.

### Phase 2 — Responsive interaction and visual design

- Design the desktop two-column layout and mobile single-column layout.
- Prototype sticky Save/Cancel actions, tab switching, ingredient creation, the pricing-method choice, validation, and save failure.
- Apply the simplified surface hierarchy, typography scale, spacing, button roles, and compact ingredient rows.
- Check 320 px, 390 px, 768 px, 900 px, and 1280 px widths, plus long cake and ingredient names.

Acceptance: there is no covered content, horizontal overflow, jumping sticky UI, or difference in Save/Cancel behavior between breakpoints.

### Phase 3 — Implementation

- Refactor the editor to use a cloned working model.
- Commit new or edited cake data only from Save.
- Make persistence return a real success or failure result before navigation.
- Change the default menu visibility for new cakes to off.
- Refactor the responsive editor layout and pricing-method control.
- Preserve existing recipe data through migration.

Acceptance: reload confirms saved changes, while cancelled changes never appear after reload.

### Phase 4 — Product QA

- Test create/save, create/cancel, edit/save, edit/cancel, failed save, invalid input, and switching tabs before either action.
- Test the complete flow at the five target widths and with the mobile keyboard open.
- Confirm the desktop summary remains visible without overlapping the editor header or form.
- Confirm mobile has no fixed element covering the final fields or Save validation messages.

Acceptance: every exit from the editor produces exactly one of two results—saved changes or no changes.

Success measures:

- At least 4 of 5 participants use Save or Cancel without searching for another way out.
- No participant expects tab switching to save their work.
- No participant finds cancelled changes on the Cakes list after returning.
- Time to create a basic cake falls without increasing data-entry errors.

## Priority order

1. Temporary working copy with strict Save and Cancel behavior.
2. Save validation, write-failure handling, and menu visibility default.
3. Sound desktop and mobile layouts with stable sticky actions.
4. Simplified Recipe, Pricing, and summary controls.
5. Visual-system cleanup and responsive QA.
