# Fofa Cost design system

This is the visual contract for product UI. New screens should use the existing shared classes in `css/app.css` instead of introducing one-off fonts, radii, or controls.

## Typography

- Display: Fraunces (`--display`) for page titles, section titles, card names, and prominent totals.
- Interface: Karla (`--body`) for navigation, labels, buttons, help text, and text inputs.
- Data: IBM Plex Mono (`--mono`) only for prices, quantities, percentages, package details, and other tabular values.

## Shape

- Controls: `--radius-control` = 10px.
- Surfaces: `--radius-surface` = 14px.
- Overlays: `--radius-overlay` = 18px.
- Fully round: `--radius-round`; reserve for badges, switches, and circular icon-only controls.

Avoid new numeric radius values in component rules. A component should use the semantic token for its role.

## Controls

- Standard height: `--control-h` = 44px.
- Compact height: `--control-h-compact` = 40px, limited to dense ingredient rows, small actions, and segmented controls.
- Border: `--control-border` = 1px.
- Primary button: `.btn.btn--primary`.
- Secondary button: `.btn.btn--ghost`.
- Quiet header or inline action: `.btn.btn--text`.
- Destructive button: `.btn.btn--danger` or `.btn.btn--danger-ghost`.
- Icon-only actions: `.iconbtn` plus the relevant modifier.
- Fields: use `UI.textField`, `UI.numberField`, `UI.select`, or `UI.textArea`; they share `.field`, `.input`, and `.select`.
- Segmented controls: use `UI.segmented`; do not recreate tab buttons locally.

Buttons and fields use the 10px control radius. Do not use pill buttons for normal actions.

## Surfaces

- Cards and list rows use the 14px surface radius and `--lift`.
- Sheets use the 18px overlay radius and `--lift-2`.
- Inline groups such as ingredient rows may be flat, but still use the shared border and surface radius.

## Color roles

- Caramel: primary action and price emphasis.
- Azulejo: selection, navigation, and focus.
- Glaze: top-level navigation and soft brand emphasis.
- Blackberry: destructive and error states.
- Green: positive profit and margin values.
- Paper/surface: page and raised-container backgrounds.

## Review checklist

- Fraunces is used only for hierarchy, not controls.
- Plex Mono is used only for numeric or tabular data.
- Normal controls are 44px; compact controls are 40px.
- Cards, controls, and overlays use their semantic radius token.
- Primary, secondary, and destructive actions use shared button classes.
- No new component duplicates an existing field, segmented control, card, sheet, or toast pattern.
