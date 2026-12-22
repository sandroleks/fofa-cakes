import { c } from '../palette';
import { leaf, plate, raspberry, round } from '../parts';
import { crumbs, drips } from '../shapes';

const { LEFT, RIGHT } = round;

/** Pale pink cream outside; sponge, cream and raspberry jam inside. */
export default () => (
  <>
    {plate()}
    {round({
      y: 60,
      top: c.raspberryCream,
      sides: [[60, 114, c.pinkLight]],
      middle: [
        [60, 114, c.white], [60, 66, c.pinkLight],
        [68, 79, c.sponge], [79, 82, c.raspberry], [86, 96, c.sponge], [96, 99, c.raspberry], [103, 114, c.sponge],
      ],
      over: (
        <>
          <path d={drips(60, [6, 10, 5, 8], 6, 180, LEFT) + drips(60, [9, 5], 6, RIGHT, 0)} fill={c.raspberryCream} />
          <path d={crumbs(105, 113, 22, 1.6, 174, LEFT + 3) + crumbs(105, 113, 8, 1.6, RIGHT - 3, 6)} fill={c.raspberry} />
        </>
      ),
    })}
    <path d="M50 62C56 51 76 46 100 46S140 50 149 57" stroke={c.white} strokeWidth={3} strokeLinecap="round" fill="none" />
    {leaf(136, 44, 1, -24)}
    {leaf(66, 45, 1, 204, c.leafLight)}
    {raspberry(80, 43, 1.1, -10)}
    {raspberry(101, 38, 1.15)}
    {raspberry(122, 42, 1.1, 10)}
    {raspberry(66, 54, 1.1, 10)}
    {raspberry(91, 53, 1.15, -6)}
    {raspberry(113, 52, 1.1, 8)}
    {raspberry(135, 54, 1.1, -10)}
    {raspberry(76, 65, 1.1, 4)}
  </>
);
