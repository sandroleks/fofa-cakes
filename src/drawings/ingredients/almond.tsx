import { c } from '../palette';
import { ground, put } from '../parts';

const almond = (x: number, y: number, size: number, turn: number) => put(x, y, size, turn, (
  <>
    <path d="M0-27C9-19 16-6 15 6 14 17 8 23 0 23S-14 17-15 6C-16-6-9-19 0-27z" fill={c.nut} />
    <path d="M0-27C9-19 16-6 15 6 14 17 8 23 0 23-4 23-7 21.7-9.5 19.5 6 18 10-4 0-27z" fill={c.nutDark} opacity={0.75} />
    <path d="M-10 2C-9.5-5-6.5-12-3-16M-4 14C-6 4-3-6-1-12M4 16C6 6 4-4 2-10" stroke={c.nutLight} strokeWidth={2} strokeLinecap="round" fill="none" />
  </>
));

/** Three almonds. */
export default () => (
  <>
    {ground(38, 50, 83)}
    {almond(60, 36, 1.15, 40)}
    {almond(28, 54, 1.2, -14)}
    {almond(60, 66, 1.18, 76)}
  </>
);
