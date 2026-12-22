import { c } from '../palette';
import { ground } from '../parts';
import { dots } from '../shapes';

/** A wooden bowl heaped with cocoa. */
export default () => (
  <>
    {ground(36, 50, 83)}
    <path d="M12 46C20 34 34 34 40 22 44 15 52 15 56 22 62 34 76 34 84 46z" fill={c.cocoa} />
    <path d="M52 17C54 18 55 20 56 22 62 34 76 34 84 46H56C64 40 58 28 52 17z" fill={c.coffeeDark} />
    <path d="M27 41C34 38 40 31 43 25" stroke={c.cocoaLight} strokeWidth={4} strokeLinecap="round" fill="none" />
    <path d="M8 45H88C88 66 74 84 48 84S8 66 8 45z" fill={c.wood} />
    <path d="M88 45C88 66 74 84 48 84 38 84 30 81.5 23.5 77.5 50 82 70 68 70 45z" fill={c.woodDark} />
    <path d="M8 45C8 40 88 40 88 45S8 50 8 45z" fill={c.walnutPale} />
    <path d="M14 45C20 41.5 76 41.5 82 45 76 48 20 48 14 45z" fill={c.coffeeDark} />
    <path d="M19 57C21 63 24 68 28 71" stroke={c.walnutPale} strokeWidth={4} strokeLinecap="round" fill="none" />
    <path d={dots([[84, 85, 2], [90, 80, 1.5], [12, 84, 1.7], [78, 88, 1.3]])} fill={c.cocoa} />
  </>
);
