import { c } from '../palette';
import { cube, ground } from '../parts';

const SOFT = [c.toastLight, c.caramelLight, c.caramel] as const;

/** Soft caramels with sauce running over them. */
export default () => (
  <>
    {ground(42, 50, 82)}
    <path d="M10 78C10 70 24 68 34 70 50 64 80 68 88 74 94 82 80 88 66 86 52 91 38 86 28 87 16 88 9 84 10 78z" fill={c.caramel} />
    <path d="M18 80C24 85 40 82 50 86" stroke={c.caramelLight} strokeWidth={3} strokeLinecap="round" fill="none" />
    {cube(30, 76, 1.2, SOFT)}
    {cube(66, 79, 1.2, SOFT)}
    {cube(48, 52, 1.25, SOFT)}
    <path d="M30 27L48 18.5 66.5 27V36C66.5 41 60 41 60 36 60 33 56 34 56 38V48C56 54 49 54 49 48V42C49 38 44 38 44 41 44 46 37.5 46 37.5 41V37C37.5 34 30 36 30 31z" fill={c.caramelDark} />
    <path d="M30 27L48 18.5 66.5 27 48 35z" fill={c.caramel} />
    <path d="M40 27L48 23" stroke={c.caramelLight} strokeWidth={3} strokeLinecap="round" />
  </>
);
