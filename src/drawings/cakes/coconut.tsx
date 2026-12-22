import { c } from '../palette';
import { leaf, plate, put, round } from '../parts';
import { drips } from '../shapes';

/** Short curved flakes, scattered over the side by hand. */
const SIDE = 'M42 76l5 2M52 90l5-1M44 100l4 3M58 74l4 3M64 104l5 1M70 88l5 2M80 112l5-1M84 96l4 2M96 88l5 0M100 118l5-1M108 102l5 1M118 114l5-2M122 92l4 2M134 106l5-2M138 88l5-1M148 98l4-3M154 82l5-2M50 114l4 2M88 124l5 0M130 122l4-1M160 96l2-2M74 118l4 2M112 86l3 2';
const TOP = 'M50 58l5-2M62 66l5 1M66 50l5-2M76 70l5 0M94 74l5-1M112 72l5 0M130 70l5-2M142 62l5-1M134 50l5 1M148 54l4 2M114 44l5 0M84 45l4-1';

/** White all over with coconut flakes, and half a coconut. */
export default () => (
  <>
    {plate()}
    {round({
      y: 62,
      top: c.white,
      sides: [[62, 114, c.cream]],
      over: (
        <>
          <path d={drips(62, [6, 10, 5, 9, 7, 11, 6, 9, 5, 8], 8)} fill={c.meringueShade} />
          <path d={drips(62, [6, 10, 5, 9, 7, 11, 6, 9, 5, 8], 5)} fill={c.white} />
          <path d={SIDE} stroke={c.meringueShade} strokeWidth={2.6} strokeLinecap="round" transform="translate(.8 1.2)" />
          <path d={SIDE} stroke={c.white} strokeWidth={2.6} strokeLinecap="round" />
        </>
      ),
    })}
    <path d={TOP} stroke={c.meringueShade} strokeWidth={2.2} strokeLinecap="round" />
    <ellipse cx={106} cy={66} rx={32} ry={7} fill={c.shadow} opacity={0.1} />
    {leaf(121, 40, 1.2, -14)}
    {leaf(80, 50, 1.05, 196, c.leafLight)}
    {put(101, 44, 1.2, -12, (
      <>
        <path d="M-22-3C-22 12-12 21 0 21S22 12 22-3z" fill={c.husk} />
        <path d="M22-3C22 12 12 21 0 21-2 21-4 20.8-6 20.2 6 18 14 9 15-3z" fill={c.huskDark} />
        <path d="M-17 6l3 5M-9 9l2 6M1 11v6M-14 1l1 3M8 8l-1 5" stroke={c.shell} strokeWidth={1.4} strokeLinecap="round" />
        <ellipse cy={-3} rx={22} ry={11} fill={c.shell} />
        <ellipse cy={-3} rx={19.5} ry={9} fill={c.white} />
        <ellipse cx={0.5} cy={-1.5} rx={13.5} ry={5.5} fill={c.coconutShade} />
        <path d="M-13-1.5C-12-6 10-7 14-1.5 8-4-6-4-13-1.5z" fill={c.coconutDark} />
      </>
    ))}
  </>
);
