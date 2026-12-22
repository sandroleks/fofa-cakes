import { c } from '../palette';
import { ground } from '../parts';

/** One big strawberry. */
export default () => (
  <>
    {ground(26, 50, 86)}
    <path d="M48 88C34 86 14 58 16 40 18 24 34 22 48 28 62 22 78 24 80 40 82 58 62 86 48 88z" fill={c.strawberry} />
    <path d="M48 88C62 86 82 58 80 40 79 32 74.5 27.5 68.5 26 72 54 62 76 48 88z" fill={c.strawberryDark} opacity={0.65} />
    <path d="M23 42C23 36 27 32 33 32" stroke={c.strawberryLight} strokeWidth={6} strokeLinecap="round" fill="none" />
    <path d="M25 54v4M36 46v4M48 52v4M60 46v4M71 52v4M31 66v4M42 64v4M54 64v4M65 64v4M40 77v3.5M52 77v3.5" stroke={c.lemonLight} strokeWidth={3} strokeLinecap="round" />
    <path d="M48 24C42 36 32 40 22 34 27 32 30 29 31 25 26 25 22 23 20 19 28 16 37 17 44 21L45 10C47 8 50 8 52 10L52 21C59 17 69 16 77 20 74 24 70 26 65 26 67 30 70 33 74 35 64 40 53 36 48 24z" fill={c.leaf} />
    <path d="M48 24C53 36 64 40 74 35 70 33 67 30 65 26 70 26 74 24 77 20 69 20 58 20 48 24z" fill={c.leafDark} opacity={0.6} />
  </>
);
