import { c } from '../palette';
import { blueberry, ground } from '../parts';

/** A pot with its lid pulled back. */
export default () => (
  <>
    {ground(28, 48)}
    <path d="M54 32C66 28 78 18 88 20 92 24 84 36 74 40z" fill={c.steelDark} />
    <path d="M54 30C66 26 76 12 86 14 92 17 86 32 74 38z" fill={c.steel} />
    <path d="M66 28C72 24 78 18 84 18" stroke={c.white} strokeWidth={2.5} strokeLinecap="round" fill="none" />
    <path d="M18 34L27 80C29 88 67 88 69 80L78 34z" fill={c.white} />
    <path d="M21.3 51L27 80C29 88 67 88 69 80L74.7 51C64 58 32 58 21.3 51z" fill={c.pot} />
    <path d="M60 37L55 86C64 85 68 83 69 80L78 34z" fill={c.shadow} opacity={0.12} />
    <ellipse cx={48} cy={34} rx={31} ry={9.5} fill={c.potLight} />
    <ellipse cx={48} cy={35} rx={27} ry={7.5} fill={c.milk} />
    <path d="M32 35C38 31 46 37 54 33.5 60 31.5 64 34 60 36.5 52 40 42 35.5 36 38 31 39 29 37 32 35z" fill={c.sugarShade} />
    {blueberry(42, 69, 1.2)}
    {blueberry(55, 72, 1.05, 40)}
    <path d="M27 44L29 56" stroke={c.white} strokeWidth={3} strokeLinecap="round" opacity={0.7} />
  </>
);
