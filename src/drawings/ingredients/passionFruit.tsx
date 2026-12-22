import { c } from '../palette';
import { ground, halfPassionFruit } from '../parts';

/** A passion fruit and half of another. */
export default () => (
  <>
    {ground(38, 50, 83)}
    <circle cx={57} cy={38} r={28} fill={c.passion} />
    <path d="M77 18.5A28 28 0 0 1 37 57.5C62 62 80 44 77 18.5z" fill={c.passionDark} />
    <path d="M37 36C38 27 44 21 51 19" stroke={c.passionLight} strokeWidth={5} strokeLinecap="round" fill="none" />
    <path d="M57 12C56 8 58 5 62 4" stroke={c.stalk} strokeWidth={4} strokeLinecap="round" fill="none" />
    <path d="M65 26l1.5 1M70 35l1 1.5M60 20l1 .5M66 46l1 1" stroke={c.passionLight} strokeWidth={2.2} strokeLinecap="round" />
    {halfPassionFruit(38, 61, 2.05, -6)}
  </>
);
