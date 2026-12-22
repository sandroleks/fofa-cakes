import { c } from '../palette';
import { ground, put } from '../parts';

const nut = (x: number, y: number, size: number, turn: number) => put(x, y, size, turn, (
  <>
    <path d="M0 21C-12 21-19 11-18-1-17-12-8-17 0-22 8-17 17-12 18-1 19 11 12 21 0 21z" fill={c.hazelnut} />
    <path d="M6-18C13-14 17.5-9 18-1 19 11 12 21 0 21-6 21-10.5 18.5-13.5 15 6 16 12-2 6-18z" fill={c.hazelnutDark} />
    <path d="M-11 2C-11-5-8-9-4-12" stroke={c.wood} strokeWidth={3.5} strokeLinecap="round" fill="none" />
    <path d="M-15.5 11C-8 6 8 6 15.5 11 13 17 7 21 0 21S-13 17-15.5 11z" fill={c.hazelnutPale} />
    <path d="M15.5 11C13 17 7 21 0 21-3 21-6 20.2-8.5 19 2 19 9 15 11 9 12.7 9.5 14.2 10.2 15.5 11z" fill={c.hazelnutShade} />
  </>
));

/** Three hazelnuts with their pale ends. */
export default () => (
  <>
    {ground(38, 50, 82)}
    {nut(49, 34, 1.1, 6)}
    {nut(28, 62, 1.12, -22)}
    {nut(68, 63, 1.15, 24)}
  </>
);
