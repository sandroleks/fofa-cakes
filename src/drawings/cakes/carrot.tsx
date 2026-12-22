import { c } from '../palette';
import { plate, put, round, shine, walnutHalf } from '../parts';
import { crumbs, drips } from '../shapes';

const small = (x: number, y: number, turn: number, size = 1) => put(x, y, size, turn, (
  <>
    <path d="M0-9c-2-4-6-5-7-9M0-9c0-5-1-7 0-12M0-9c2-4 5-5 7-8" stroke={c.leaf} strokeWidth={3} strokeLinecap="round" fill="none" />
    <path d="M-6-7C-4-11 4-11 6-7 6 0 3 9 0 14-3 9-6 0-6-7z" fill={c.orange} />
    <path d="M6-7C6 0 3 9 0 14 2 6 3 0 2-10 4-10 5.5-9 6-7z" fill={c.orangeDark} />
    <path d="M-5-4h4M-4 2h3.5" stroke={c.orangeDark} strokeWidth={1.3} strokeLinecap="round" />
  </>
));

/** Brown crumb with orange in it, thick white cream, walnuts and two marzipan carrots. */
export default () => (
  <>
    {plate()}
    {round({
      y: 60,
      top: c.cream,
      sides: [[60, 114, c.carrotSponge], [83, 91, c.cream]],
      over: (
        <>
          <path d={crumbs(70, 82, 16, 1.9, 174, 6) + crumbs(94, 110, 24, 1.9, 176, 4, 4)} fill={c.orange} />
          <path d={crumbs(70, 82, 12, 1.5, 172, 8, 9) + crumbs(94, 110, 18, 1.6, 176, 4, 13)} fill={c.hazelnutDark} />
          <path d={drips(60, [4, 7, 3, 6, 5, 8, 3, 6, 4], 6)} fill={c.cream} />
        </>
      ),
    })}
    {shine(58, c.white, 1)}
    <path d="M46 63c7 8 30 12 54 12s47-4 54-12c-6 5-30 8-54 8s-48-3-54-8z" fill={c.creamShade} />
    {walnutHalf(62, 58, 0.85, -14)}
    {walnutHalf(80, 68, 0.9, 8)}
    {walnutHalf(122, 68, 0.9, -8)}
    {walnutHalf(140, 57, 0.85, 14)}
    {small(91, 51, 24)}
    {small(112, 51, -22)}
  </>
);
