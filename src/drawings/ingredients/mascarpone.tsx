import { c } from '../palette';
import { ground } from '../parts';

/** An open round tub with a soft swirl. */
export default () => (
  <>
    {ground(36, 48)}
    <path d="M12 40L19 78C21 88 75 88 77 78L84 40z" fill={c.milk} />
    <path d="M14.5 53L19 78C21 88 75 88 77 78L81.5 53C70 61 26 61 14.5 53z" fill={c.tub} />
    <path d="M16 62L17.2 68C28 76 68 76 78.8 68L80 62C68 70 28 70 16 62z" fill={c.tubStripe} />
    <path d="M62 44L58 85C70 84 76 82 77 78L84 40z" fill={c.shadow} opacity={0.1} />
    <ellipse cx={48} cy={40} rx={38} ry={12} fill={c.white} />
    <ellipse cx={48} cy={41} rx={33.5} ry={9.5} fill={c.creamShade} />
    <path d="M16 39C18 30 30 32 32 27 35 18 48 21 50 12 56 14 62 19 61 25 70 25 79 30 80 40 76 52 20 52 16 39z" fill={c.milk} />
    <path d="M50 12C56 14 62 19 61 25 70 25 79 30 80 40 78 46 64 49 50 49 66 46 74 38 62 33 54 33 50 30 54 24 55 20 54 15 50 12z" fill={c.creamShade} />
    <path d="M24 39C32 44 46 43 53 39M37 28C42 31 47 30 50 28" stroke={c.creamShade} strokeWidth={2.5} strokeLinecap="round" fill="none" />
  </>
);
