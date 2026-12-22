import { c } from '../palette';
import { almond, hazelnut, plate, round, shine, walnutHalf } from '../parts';
import { crumbs, drips } from '../shapes';

const { LEFT, RIGHT } = round;

/** Nutty sponge and cream, chopped nuts on the side, whole ones on top. */
export default () => (
  <>
    {plate()}
    {round({
      y: 60,
      top: c.mousseLight,
      sides: [[60, 114, c.mousseLight]],
      middle: [[60, 114, c.nut], [60, 66, c.mousseLight], [79, 84, c.cream], [97, 102, c.cream]],
      over: (
        <>
          <path d={crumbs(82, 112, 34, 2.4, 177, LEFT + 3) + crumbs(82, 112, 12, 2.4, RIGHT - 3, 5)} fill={c.hazelnutPale} />
          <path d={crumbs(84, 113, 30, 2.1, 177, LEFT + 3, 5) + crumbs(84, 113, 10, 2.1, RIGHT - 3, 5, 5)} fill={c.nutDark} />
          <path d={drips(60, [8, 13, 6, 11], 6, 180, LEFT) + drips(60, [11, 6], 6, RIGHT, 0)} fill={c.cream} />
        </>
      ),
    })}
    <path d="M36 60A64 15.5 0 0 1 100 43.5 64 15.5 0 0 1 163 57C150 64 130 66 119 63.5L100 60 78 71C54 70 38 66 36 60z" fill={c.cream} />
    {shine(57, c.white, 1)}
    {walnutHalf(62, 57, 1, -12)}
    {almond(82, 50, 0.44, 52)}
    {walnutHalf(101, 48, 1, 6)}
    {almond(121, 50, 0.44, -50)}
    {walnutHalf(141, 56, 1, 14)}
    {hazelnut(82, 64, 0.46, -8)}
    <path d="M106 103l2 .5M118 91l2 .5M128 109l2 .5M136 88l2 .5M112 74l2 .5M130 75l2 .5M141 110l2 .5" stroke={c.nutDark} strokeWidth={2.4} strokeLinecap="round" />
  </>
);
