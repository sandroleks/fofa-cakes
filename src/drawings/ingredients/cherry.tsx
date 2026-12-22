import { c } from '../palette';
import { cherry, ground, leaf } from '../parts';

/** Two cherries on their stalks. */
export default () => (
  <>
    {ground(36, 50, 84)}
    <path d="M30 56C32 38 42 22 58 12M66 62C66 44 64 26 58 12" stroke={c.leafDark} strokeWidth={3.5} strokeLinecap="round" fill="none" />
    {leaf(57, 14, 1.7, 12)}
    {cherry(29, 64, 2.5, false)}
    {cherry(67, 67, 2.5, false)}
    <path d="M25 48C28 50 32 50 35 48M63 51C65 53 69 53 72 51" stroke={c.cherryDark} strokeWidth={2.5} strokeLinecap="round" fill="none" />
  </>
);
