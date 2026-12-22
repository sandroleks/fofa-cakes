import { c } from '../palette';
import { ground, put } from '../parts';

/** A rolled stick, lying down: both ends curl in. */
const stick = (x: number, y: number) => put(x, y, 1, 0, (
  <>
    <path d="M-36-7H34V7H-36z" fill={c.cinnamon} />
    <path d="M-36 1H34V7H-36z" fill={c.burntLight} />
    <path d="M-28-4H-6M4-3.5H22" stroke={c.cinnamonLight} strokeWidth={2.5} strokeLinecap="round" />
    <ellipse cx={34} rx={5} ry={7.2} fill={c.cinnamonLight} />
    <path d="M36 4.5C31.5 5 31-4 34.5-4 37.5-3.5 36.5 2 34.5 1.5" stroke={c.cinnamonDark} strokeWidth={2} strokeLinecap="round" fill="none" />
    <ellipse cx={-36} rx={3.5} ry={7} fill={c.burntLight} />
  </>
));

/** Cinnamon sticks tied together, and star anise. */
export default () => (
  <>
    {ground(40, 48, 84)}
    <g transform="rotate(-24 48 48)">
      {stick(50, 31)}
      {stick(47, 57)}
      {stick(51, 44)}
      <path d="M42 22C46 32 46 54 42 65L51 65C55 54 55 32 51 22z" fill={c.creamShade} />
      <path d="M47 22C51 32 51 54 47 65H51C55 54 55 32 51 22z" fill={c.paperDark} />
    </g>
    {put(72, 71, 1, 8, (
      <>
        <path d="M0 0L-4-9 0-18 4-9zM0 0L3.5-9.2 12.7-12.7 9.2-3.5zM0 0L9-4 18 0 9 4zM0 0L9.2 3.5 12.7 12.7 3.5 9.2zM0 0L4 9 0 18-4 9zM0 0L-3.5 9.2-12.7 12.7-9.2 3.5zM0 0L-9 4-18 0-9-4zM0 0L-9.2-3.5-12.7-12.7-3.5-9.2z" fill={c.cinnamonDark} stroke={c.cinnamonDark} strokeWidth={3} strokeLinejoin="round" />
        <path d="M0-14V-7M9.9-9.9L5-5M14 0H7M9.9 9.9L5 5M0 14V7M-9.9 9.9L-5 5M-14 0H-7M-9.9-9.9L-5-5" stroke={c.cinnamonLight} strokeWidth={2.8} strokeLinecap="round" />
        <circle r={3} fill={c.huskDark} />
      </>
    ))}
  </>
);
