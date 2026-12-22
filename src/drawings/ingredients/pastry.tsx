import { c } from '../palette';
import { ground } from '../parts';

/** A sheet of pastry in thin layers, under a rolling pin. */
export default () => (
  <>
    {ground(43, 49, 84)}
    <path d="M6 61L50 82V87L6 66z" fill={c.paperDark} />
    <path d="M50 82L92 58V63L50 87z" fill={c.toastLight} />
    <path d="M7 63.5L50 84.5 91 60.5" stroke={c.crustDark} strokeWidth={1.3} fill="none" />
    <path d="M8 58L44 38Q49 35.5 54 37.5L90 54Q94 57 90 60L55 80Q50 83 45 80.5L8 63.5Q4 61 8 58z" fill={c.paperLight} />
    <path d="M90 54Q94 57 90 60L55 80Q50 83 45 80.5L30 73.5C52 76 72 66 78 48.5z" fill={c.paper} />
    <path d="M22 60l4-2M36 70l4-1M66 66l4-2M74 57l3-1M54 74l3-1" stroke={c.white} strokeWidth={3} strokeLinecap="round" />
    <path d="M10 26L20 31M76 57L88 63" stroke={c.woodDark} strokeWidth={7.5} strokeLinecap="round" />
    <path d="M10 24.5L18 28.5M78 56L87 60.5" stroke={c.wood} strokeWidth={3} strokeLinecap="round" />
    <path d="M22 56L70 78C76 76 80 72 80 64L30 44z" fill={c.shade} opacity={0.18} />
    <path d="M27 21L78 45C84 49 80 66 71 66L20 42C13 38 18 20 27 21z" fill={c.wood} />
    <path d="M80 47C83 53 78 66 71 66L20 42C17 40 16 36.5 16.5 32.5 34 41 52 49 70 56 75 57 79 53 80 47z" fill={c.woodDark} />
    <path d="M28 27L68 46" stroke={c.walnutPale} strokeWidth={4} strokeLinecap="round" />
  </>
);
