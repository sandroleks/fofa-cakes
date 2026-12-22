import { c } from '../palette';
import { plate, put } from '../parts';

/** A pastel de nata: leaves of thin pastry around custard, burnt in spots. */
const tart = (x: number, y: number, size: number) => put(x, y, size, 0, (
  <>
    <path d="M-31-8L-22 17C-20 24 20 24 22 17L31-8z" fill={c.crustDark} />
    <path d="M-31-8L-22 17C-21 20-17 22-13 22.5L-21-4zM-12-2L-7 23.3C-4 23.6-1 23.7 2 23.7L0 0zM12-2L10 23C14 22.5 17 21.5 19 20.2L22-4z" fill={c.toastLight} />
    <path d="M31-8L22 17C20 21 12 23 3 23.5 14 16 18 6 18-4z" fill={c.shade} opacity={0.22} />
    <path d="M-29 0C-14 8 14 8 28 0M-26 8C-12 15 12 15 25 8" stroke={c.toastDark} strokeWidth={1.3} strokeLinecap="round" opacity={0.6} fill="none" />
    <path d="M-33-9C-34-13-29-15-27-16-22-21-10-22 0-22S22-21 27-16C29-15 34-13 33-9 31-5 28-5 25-2 16 3-16 3-25-2-28-5-31-5-33-9z" fill={c.crust} />
    <ellipse cy={-10} rx={27} ry={9.5} fill={c.toast} />
    <ellipse cy={-9.3} rx={26} ry={8.5} fill={c.butter} />
    <path d="M-20-9C-20-13-12-15-8-13S-6-8-11-7-20-6-20-9zM3-13C6-16 16-15 17-12S12-9 8-10 1-11 3-13zM-3-5C0-7 7-7 9-5S5-1.8 1-2-6-3-3-5z" fill={c.burntLight} />
    <path d="M-17-10C-16-12-12-13-10-12S-10-9-13-9-18-8-17-10zM7-13C9-14 13-13.5 14-12.5S11-11 9.5-11.3 5.5-12 7-13z" fill={c.burnt} />
    <path d="M-22-13C-17-16-9-17.3-2-17.4" stroke={c.butterPale} strokeWidth={1.8} strokeLinecap="round" fill="none" />
  </>
));

/** Three warm custard tarts. */
export default () => (
  <>
    {plate(74, -2)}
    {tart(101, 79, 0.98)}
    {tart(67, 106, 1.05)}
    {tart(134, 107, 1.05)}
  </>
);
