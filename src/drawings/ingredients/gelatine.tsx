import { c } from '../palette';
import { ground } from '../parts';

/** A clear jelly turned out of its mould, and a leaf of gelatine behind it. */
export default () => (
  <>
    {ground(40, 50, 84)}
    <g transform="translate(-4 1) rotate(12 66 40)">
      <rect x={47} y={6} width={38} height={62} rx={2} fill={c.batter} opacity={0.9} />
      <path d="M47 20L61 6M47 36L77 6M47 52L85 14M49 66L85 30M65 68L85 46M71 6L85 20M57 6L85 34M47 12L85 50M47 28L85 66M47 44L71 68" stroke={c.leafGelatine} strokeWidth={1.2} opacity={0.75} />
      <rect x={47} y={6} width={38} height={62} rx={2} fill="none" stroke={c.leafGelatine} strokeWidth={2} />
    </g>
    <ellipse cx={42} cy={79} rx={38} ry={9} fill={c.cardShade} />
    <ellipse cx={42} cy={77} rx={38} ry={9} fill={c.white} />
    <path d="M10 74C10 66 14 62 17 54 18 48 20 42 23 37 28 29 56 29 61 37 64 42 66 48 67 54 70 62 74 66 74 74 72 82 64 79 60 82 54 85 49 81 42 82.5 35 81 30 85 24 82 20 79 12 82 10 74z" fill={c.raspberryLight} />
    <path d="M61 37C64 42 66 48 67 54 70 62 74 66 74 74 72 82 64 79 60 82 54 85 49 81 42 82.5 56 70 60 50 54 32.5 57 33.5 59.5 35 61 37z" fill={c.raspberry} opacity={0.6} />
    <path d="M30 43C27 54 25 66 24 81M42 44V82M54 43C57 54 59 66 60 81" stroke={c.raspberry} strokeWidth={2.5} strokeLinecap="round" opacity={0.5} fill="none" />
    <ellipse cx={42} cy={37} rx={19.5} ry={6.5} fill={c.pinkLight} />
    <ellipse cx={42} cy={37.5} rx={10} ry={3} fill={c.raspberryLight} />
    <path d="M21 52C19 59 17 64 16 70" stroke={c.white} strokeWidth={4} strokeLinecap="round" opacity={0.8} fill="none" />
    <path d="M35 49C34 55 33.5 60 33.5 65" stroke={c.white} strokeWidth={3} strokeLinecap="round" opacity={0.55} fill="none" />
  </>
);
