import { c } from '../palette';
import { ground, put } from '../parts';

/** A small sachet and a spoon of powder. */
export default () => (
  <>
    {ground(38, 50, 84)}
    {put(42, 46, 1, -7, (
      <>
        <path d="M-25-36L-20-32-15-36-10-32-5-36 0-32 5-36 10-32 15-36 20-32 25-36V36H-25z" fill={c.white} />
        <path d="M-25-24H25V36H-25z" fill={c.sachet} />
        <path d="M12-34L15-36 20-32 25-36V36H8z" fill={c.shadow} opacity={0.1} />
        <circle cy={4} r={17} fill={c.paperLight} />
        <path d="M-8 7H8L6 15H-6z" fill={c.caramel} />
        <path d="M-11 6C-13 0-8-3-6-3-5-9 5-9 6-3 8-3 13 0 11 6 8 9-8 9-11 6z" fill={c.sponge} />
        <path d="M-6 1C-5-2-3-4 0-4" stroke={c.white} strokeWidth={2} strokeLinecap="round" fill="none" />
        <path d="M-25 27H25V31H-25z" fill={c.white} opacity={0.7} />
      </>
    ))}
    <path d="M70 72L88 54" stroke={c.steelDark} strokeWidth={5} strokeLinecap="round" />
    <path d="M71 70L87 54" stroke={c.steel} strokeWidth={2} strokeLinecap="round" />
    <ellipse cx={62} cy={78} rx={15} ry={8} transform="rotate(-18 62 78)" fill={c.steelDark} />
    <path d="M48 78C52 70 58 67 64 67 71 67 75 71 76 74 72 80 54 85 48 78z" fill={c.white} />
    <path d="M76 74C72 80 54 85 48 78 58 80 68 77 70 69 73 70 75 72 76 74z" fill={c.sugarDark} />
  </>
);
