import { c } from '../palette';
import { ground } from '../parts';
import { dots } from '../shapes';

/** A plain card box for a cake, with a window in its lid. */
export default () => (
  <>
    {ground(43, 49, 83)}
    <path d="M7 41L46 57V86L7 68z" fill={c.paper} />
    <path d="M46 57L91 39V66L46 86z" fill={c.paperDark} />
    <path d="M7 41L51 24 91 39 46 57z" fill={c.paperLight} />
    <path d="M20 41L51 29.5 78 39 46.5 51.5z" fill={c.paperDark} />
    <path d="M22.5 41.2L51 30.8 75.5 39.2 46.5 50.3z" fill={c.raspberryCream} />
    <ellipse cx={49} cy={41} rx={18} ry={7} fill={c.pink} />
    <path d={dots([[36.5, 40, 2.8], [43.5, 37, 2.8], [52, 36.6, 2.8], [59.5, 38.8, 2.8], [59, 43, 2.8], [51, 45.6, 2.8], [42, 44.6, 2.8]], 0.75)} fill={c.white} />
    <path d="M7 41L46 57 91 39V44.5L46 63 7 46.5z" fill={c.milk} />
    <path d="M46 57L91 39V44.5L46 63z" fill={c.creamShade} />
    <path d="M20 52L32 57V62C32 65 20 60 20 57z" fill={c.creamShade} />
  </>
);
