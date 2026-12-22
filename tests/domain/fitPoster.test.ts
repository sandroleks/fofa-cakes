import { expect, it } from 'vitest';
import { MOST_DESCRIPTION, usedRoom } from '../../src/screens/Menu/fitPoster';

it.each([
  ['nothing', '', 0],
  ['spaces only', '  \n ', 0],
  ['one line', 'Creamy.', 7],
  ['line breaks count as spaces', 'Creamy\n\nand light', 16],
  ['a full line', 'a'.repeat(70), 70],
  ['two full lines', `${'a'.repeat(70)} ${'b'.repeat(70)}`, 140],
  ['what a long word leaves empty', `${'a'.repeat(60)} ${'b'.repeat(20)}`, 90],
  ['an emoji is one sign, joined or not', '👩‍👩‍👧‍👦🍋', 2],
])('the room a description uses: %s', (_, text, used) => {
  expect(usedRoom(text)).toBe(used);
});

it('is too much from the third line on', () => {
  expect(usedRoom(`${'a'.repeat(40)} ${'b'.repeat(40)} ${'c'.repeat(40)}`)).toBeGreaterThan(MOST_DESCRIPTION);
});
