import { c } from '../palette';
import { ground, leaf, put } from '../parts';

/** A mango, and a cheek of one cut into cubes. */
export default () => (
  <>
    {ground(39, 50, 84)}
    {leaf(62, 14, 1.5, 6)}
    <path d="M62 13C78 16 88 32 82 48 76 65 56 74 38 70 22 66 16 50 24 36 32 21 46 10 62 13z" fill={c.mango} />
    <path d="M62 13C78 16 88 32 82 48 76 65 56 74 38 70 34 69 30 67 27.5 64.5 56 66 76 42 62 13z" fill={c.orangeDark} opacity={0.6} />
    <path d="M62 13C50 10.5 40 17 32 25.5 40 32 58 30 70 16.5 67.5 14.8 65 13.6 62 13z" fill={c.mangoRed} opacity={0.85} />
    <path d="M27 46C28 39 31 34 35 30" stroke={c.butterPale} strokeWidth={4.5} strokeLinecap="round" opacity={0.8} fill="none" />
    <path d="M62 15C62 11 63 8 65 6" stroke={c.stalk} strokeWidth={4} strokeLinecap="round" fill="none" />
    {put(58, 71, 1, -8, (
      <>
        <path d="M-32-4C-28 12-14 17 0 17S28 12 32-4z" fill={c.mangoRed} />
        <path d="M32-4C28 12 14 17 0 17-4 17-8 16.6-12 15.6 8 14 20 6 22-4z" fill={c.orangeDark} opacity={0.6} />
        <path d="M-32-4C-28-9-24-12-20-11L-17-15-9-12-6-17 2-13 5-17.5 12-13 17-15.5 21-11C26-11 30-8 32-4 28 5 14 8 0 8S-28 5-32-4z" fill={c.honeyLight} />
        <path d="M-18-10L-20 4M-7-12L-7 7M4-12L5 7M16-11L18 5M-29-4C-14 2 14 2 29-4" stroke={c.jellyDark} strokeWidth={2.2} strokeLinecap="round" fill="none" />
      </>
    ))}
  </>
);
