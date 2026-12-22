import { c } from '../palette';
import { ground, leaf, put } from '../parts';

/** A peach, and half of one with its stone. */
export default () => (
  <>
    {ground(38, 50, 84)}
    {leaf(44, 16, 1.6, -4)}
    <path d="M42 19C28 10 10 22 11 42 12 60 28 71 42 71S73 60 73 42C73 22 56 10 42 19z" fill={c.peach} />
    <path d="M42 19C56 10 73 22 73 42 73 60 56 71 42 71 35 71 28 68.5 22.5 64 50 66 64 42 52 16.5 48 16 45 17 42 19z" fill={c.peachRed} opacity={0.85} />
    <path d="M42 19C35 28 33 40 36 52" stroke={c.peachRed} strokeWidth={3} strokeLinecap="round" fill="none" />
    <path d="M19 42C19 35 22 29 27 26" stroke={c.strawberryPale} strokeWidth={5.5} strokeLinecap="round" fill="none" />
    <path d="M42 21C42 16 43 12 46 9" stroke={c.husk} strokeWidth={4} strokeLinecap="round" fill="none" />
    {put(66, 64, 1, 0, (
      <>
        <circle cx={1.5} cy={1.5} r={21.5} fill={c.peachRed} />
        <circle r={21} fill={c.honeyLight} />
        <circle r={15} fill={c.butterLight} opacity={0.6} />
        <path d="M0-12C8-10 11-3 10 3 9 9 4 12 0 12S-9 9-10 3C-11-3-8-10 0-12z" fill={c.cinnamon} />
        <path d="M3-11C9.5-8.5 11-2.5 10 3 9 9 4 12 0 12-2 12-4 11.3-5.5 10 4 9 7-1 3-11z" fill={c.cinnamonDark} />
        <path d="M-5-4l2 3M-5 4l3 1M1-6l0 3M2 4l1 2" stroke={c.cinnamonLight} strokeWidth={1.8} strokeLinecap="round" />
      </>
    ))}
  </>
);
