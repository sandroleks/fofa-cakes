import { c } from '../palette';
import { ground } from '../parts';
import { dots } from '../shapes';

const flat = (y: number, x: number) => (
  <g key={y}>
    <path d={`M${x - 31} ${y}v6c0 6 14 10 31 10s31-4 31-10v-6z`} fill={c.toast} />
    <ellipse cx={x} cy={y} rx={31} ry={10} fill={c.biscuitLight} />
  </g>
);

/** A stack of round biscuits with one leaning on it. */
export default () => (
  <>
    {ground(42, 50, 84)}
    {flat(70, 40)}
    {flat(60, 42)}
    {flat(50, 39)}
    {flat(40, 41)}
    <g transform="translate(63 57) rotate(14)">
      <ellipse cx={3.5} cy={1} rx={24} ry={28} fill={c.toastDark} />
      <ellipse rx={24} ry={28} fill={c.crustDark} />
      <ellipse rx={19.5} ry={23} fill="none" stroke={c.toast} strokeWidth={2} strokeDasharray="3 4" strokeLinecap="round" />
      <path d={dots([[0, -12, 2], [-9, -4, 2], [9, -4, 2], [0, 1, 2], [-8, 9, 2], [8, 9, 2], [0, 14, 2]])} fill={c.toastDark} />
      <path d="M-20-10C-18-17-13-22-8-24" stroke={c.jamLight} strokeWidth={3} strokeLinecap="round" fill="none" />
    </g>
  </>
);
