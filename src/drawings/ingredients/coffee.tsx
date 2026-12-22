import { c } from '../palette';
import { ground, put } from '../parts';

const bean = (x: number, y: number, size: number, turn: number) => put(x, y, size, turn, (
  <>
    <ellipse rx={15} ry={21} fill={c.coffee} />
    <path d="M7-18.5C12-15 15-8 15 0 15 11.6 8.3 21-0 21-4 21-7.5 19-10.2 15.5 6 16 12 0 7-18.5z" fill={c.chocolate} />
    <path d="M2-20C-6-11 7-3 1 5-3 10-2 15 1 20" stroke={c.chocolateDark} strokeWidth={3.5} strokeLinecap="round" fill="none" />
    <path d="M-10-3C-10-9-8-13-5.5-15.5" stroke={c.mousse} strokeWidth={3} strokeLinecap="round" fill="none" />
  </>
));

/** Three roasted beans. */
export default () => (
  <>
    {ground(38, 50, 82)}
    {bean(51, 31, 1.08, 62)}
    {bean(28, 62, 1.08, 18)}
    {bean(67, 64, 1.12, -32)}
  </>
);
