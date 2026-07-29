# Menu builder design QA

## Source and state

- Reference: `codex-clipboard-db2ba865-a833-4ad9-8007-245d3ce6fa8b.png`
- Implementation capture: `.codex/tmp/menu-actual-final.png`
- Combined comparison: `.codex/tmp/menu-comparison-final.png`
- Story size: 1080 × 1920
- Compared state: three cakes on the first page

## Visual checks

- Full-width pink paper header and ivory paper body match the selected direction.
- Generated FOFA seal is centered and proportioned to the reference.
- `CAKE MENU` and the Porto lockup match the reference hierarchy and placement.
- Cake name, weight, price, and description hierarchy remains clear at story scale.
- Three fixed cake rows align with the selected spacing and dotted separators.
- Ordering badge reads `Pre-order 3 days ahead` and sits above the handle.
- Footer and essential content remain clear of the extreme bottom edge.
- No cheesecake illustration is present.

## Functional checks

- 1–3 selected cakes generate one 1080 × 1920 slide.
- 4 selected cakes generate two slides: `Slide 1 of 2` and `Slide 2 of 2`.
- Each slide repeats the branded header and ordering footer.
- Multi-page stories show an unobtrusive page number on the exported image.
- Existing save and share actions remain available for every generated slide.

## Result

final result: passed
