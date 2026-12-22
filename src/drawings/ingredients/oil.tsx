import { c } from '../palette';
import { ground, leaf } from '../parts';

/** A bottle of golden oil. */
export default () => (
  <>
    {ground(26, 50, 86)}
    <path d="M40 18H56V34C56 40 68 43 68 54V80Q68 87 61 87H35Q28 87 28 80V54C28 43 40 40 40 34z" fill={c.bottle} />
    <path d="M40 32H56V34C56 40 68 43 68 54V80Q68 87 61 87H35Q28 87 28 80V54C28 43 40 40 40 34z" fill={c.oil} />
    <path d="M51 18H56V34C56 40 68 43 68 54V80Q68 87 61 87H52C58 80 59 70 58 56 57 46 50 42 51 34z" fill={c.oilDark} opacity={0.7} />
    <path d="M40 9Q40 7 42 7H54Q56 7 56 9V20H40z" fill={c.wood} />
    <path d="M50 7H54Q56 7 56 9V20H50z" fill={c.woodDark} />
    <rect x={38} y={18} width={20} height={5} rx={2.5} fill={c.cream} />
    <path d="M34 53V62" stroke={c.custard} strokeWidth={4} strokeLinecap="round" />
    <path d="M28 62H68V80H28z" fill={c.milk} />
    <path d="M58 62H68V80H57.5z" fill={c.meringueShade} />
    <ellipse cx={47} cy={72} rx={5.5} ry={6.5} fill={c.pistachioDark} />
    <path d="M44.5 71c0-2 .8-3 2-3.6" stroke={c.pistachioLight} strokeWidth={1.7} strokeLinecap="round" fill="none" />
    {leaf(48, 66, 0.6, -20, c.leafDark)}
  </>
);
