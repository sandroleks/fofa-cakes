import { c } from '../palette';
import { ground, leaf } from '../parts';

/** A red apple. */
export default () => (
  <>
    {ground(30, 50, 85)}
    <path d="M48 30C40 22 14 20 13 48 13 70 28 88 38 87 43 87 45 85 48 85S53 87 58 87C68 88 83 70 83 48 82 20 56 22 48 30z" fill={c.apple} />
    <path d="M70 25C78 29 83 36 83 48 83 70 68 88 58 87 53 87 51 85 48 85 46 85 44 85.5 42 86.2 66 78 78 52 70 25z" fill={c.appleDark} opacity={0.75} />
    <path d="M21 50C21 40 25 34 32 32" stroke={c.appleLight} strokeWidth={6} strokeLinecap="round" fill="none" />
    <path d="M36 28C42 35 54 35 60 28 55 26 51 27 48 30 45 27 41 26 36 28z" fill={c.appleDeep} />
    <path d="M48 31C48 22 50 14 54 9" stroke={c.husk} strokeWidth={4.5} strokeLinecap="round" fill="none" />
    {leaf(51, 20, 1.65, -4)}
  </>
);
