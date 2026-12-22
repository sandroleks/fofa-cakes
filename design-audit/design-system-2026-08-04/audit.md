# Fofa Cost design-system audit and consolidation

## Audit scope

The full application shell and its primary product surfaces: Cakes, Pantry, Menu, Settings, Create Cake, and the ingredient sheet. The review focused on typography, corner radius, controls, fields, buttons, cards, tabs, and overlays. Accessibility behavior was not included.

## User goal

Make the app feel like one product rather than a collection of separately styled screens, while preserving the existing Fofa palette and the cleaner Create Cake direction.

## What was inconsistent

1. Three shape languages were mixed together: pill buttons and tabs, 20px soft cards, and 7–10px rectangular editor controls.
2. Standard controls varied between 38, 40, 42, 44, and 46px in rendered height.
3. The Create Cake editor overrode shared button and segmented-control radii with local numbers.
4. Numeric and text type roles were difficult to audit because `select` was included in a global mono-font rule and corrected later by selector order.
5. More than 200 lines of obsolete recipe editor, summary drawer, slider, and pricing CSS remained in the active stylesheet.
6. Sheet action spacing was expressed with inline styles rather than reusable layout rules.

## Consolidated system

- Typography: Fraunces for hierarchy, Karla for interface text, IBM Plex Mono for numeric and tabular data.
- Controls: 44px standard height and 40px compact height.
- Radius: 10px controls, 14px surfaces, 18px overlays; fully round treatment is reserved for badges, switches, and circular icon-only buttons.
- Buttons: shared primary, ghost, text, danger, and danger-ghost variants.
- Fields: one height, border, radius, fill, and focus treatment across Settings, sheets, and Create Cake.
- Segmented controls: one 10px track with 8px selections for global and in-editor tabs.
- Cards: Cakes, Pantry, Menu, Settings, mobile ingredient rows, and toasts use the 14px surface token.
- Sheets: the ingredient sheet uses the 18px overlay token.

## Flow evidence

1. Cakes list — healthy. Primary and row actions now use the same rectangular button family; cards use the shared surface radius.
   - Before: `02-cakes-before.jpg`
   - After: `06-cakes-after.jpg`
2. Pantry — healthy. Page actions, list surfaces, and typography now match Cakes.
   - Before: `03-pantry-before.jpg`
   - After: `07-pantry-after.jpg`
3. Menu — healthy. Tabs, cards, primary action, and switches have explicit and consistent roles.
   - Before: `04-menu-before.jpg`
   - After: `08-menu-after.jpg`
4. Settings — healthy. Cards and fields use shared tokens; numeric inputs remain mono while labels and help text remain Karla.
   - Before: `05-settings-before.jpg`
   - After: `09-settings-after.jpg`
5. Create Cake — healthy. Save, Cancel, tabs, fields, More, and Add ingredient now use shared component variants.
   - Desktop: `17-editor-desktop-final.jpg`
   - Mobile: `16-editor-mobile-after.jpg`
6. Ingredient sheet — healthy. The sheet uses the same 44px fields and buttons, 10px control radius, and 18px overlay radius.
   - Mobile: `13-field-sheet-mobile-after.jpg`

## Verification

- Verified at 320, 390, 768, 900, 1024, and 1280 CSS pixels.
- No horizontal overflow at any checked width.
- Standard fields and primary actions render at 44px with 10px radii.
- Create Cake remains single-column through 900px and switches to its summary rail at 1024px.
- Shared typography resolves to Fraunces, Karla, and IBM Plex Mono in their intended roles.
- Before/after comparison: `design-system-before-after.png`.
- System reference: `../../docs/design-system.md`.
