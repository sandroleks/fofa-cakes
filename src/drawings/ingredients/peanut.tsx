import { c } from '../palette';
import { ground, put } from '../parts';

const BODY = 'M0-29C9-29 14-22 13-14 12-8 9-6 9-1 9 4 15 7 15 15 15 24 8 30 0 30S-15 24-15 15C-15 7-9 4-9-1-9-6-12-8-13-14-14-22-9-29 0-29z';

const shell = (x: number, y: number, size: number, turn: number) => put(x, y, size, turn, (
  <>
    <path d={BODY} fill={c.crustDark} />
    <path d="M6-27.5C11.5-25 14-20 13-14 12-8 9-6 9-1 9 4 15 7 15 15 15 24 8 30 0 30-5 30-9 27.7-12 24 4 25 6 12 3 2 1-6 9-14 6-27.5z" fill={c.toast} />
    <path d="M-7-20v3M0-22v3M-8-12v2.5M1-13v3M-2-5v3M-9 11v3M-2 6v3M-10 19v2.5M-3 15v3M4 20v3M7 11v3M-4 23v2.5" stroke={c.toastDark} strokeWidth={2.2} strokeLinecap="round" />
    <path d="M-9.5-17C-9-21-7-24-4-25" stroke={c.crustLight} strokeWidth={3} strokeLinecap="round" fill="none" />
  </>
));

/** Two peanuts in their shells and two without. */
export default () => (
  <>
    {ground(39, 50, 83)}
    {shell(58, 36, 1.1, 52)}
    {shell(32, 54, 1.12, -12)}
    {put(62, 72, 1, 74, (
      <>
        <ellipse rx={8.5} ry={12} fill={c.cinnamon} />
        <path d="M5-9.7C10-3 9.5 12 0 12-3 12-5.5 10.5-7 7.5 3 7 6 0 5-9.7z" fill={c.cinnamonDark} />
        <path d="M-5-2C-4.5-5-3.5-7-2-8" stroke={c.cinnamonLight} strokeWidth={2.5} strokeLinecap="round" fill="none" />
      </>
    ))}
    {put(82, 64, 1, 22, (
      <>
        <ellipse rx={8} ry={11.5} fill={c.paper} />
        <path d="M4.5-9.5C9.5-3 9 11.5 0 11.5-3 11.5-5.5 10-6.5 7 3 6.5 5.5 0 4.5-9.5z" fill={c.paperDark} />
        <path d="M0-11C-1.5-4 1-1 0 10" stroke={c.crustDark} strokeWidth={1.5} fill="none" />
      </>
    ))}
  </>
);
