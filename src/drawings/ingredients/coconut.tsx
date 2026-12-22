import { c } from '../palette';
import { ground } from '../parts';

/** Half a coconut in front of a whole one. */
export default () => (
  <>
    {ground(40, 50, 84)}
    <circle cx={60} cy={38} r={28} fill={c.husk} />
    <path d="M80 18.5A28 28 0 0 1 60 66H54C76 60 86 42 80 18.5z" fill={c.huskDark} />
    <path d="M44 24l5-4M54 16l6-2M66 22l5 3M78 34l2 6M58 26l4 1M72 46l3 4" stroke={c.shell} strokeWidth={2.5} strokeLinecap="round" />
    <path d="M8 56C8 74 22 86 40 86S72 74 72 56z" fill={c.husk} />
    <path d="M72 56C72 74 58 86 40 86 35 86 30 85 26 83 46 84 58 72 58 56z" fill={c.huskDark} />
    <path d="M17 68l3 5M27 74l3 6M41 77v5M12 61l1 2" stroke={c.shell} strokeWidth={2.5} strokeLinecap="round" />
    <ellipse cx={40} cy={56} rx={32} ry={15} fill={c.shell} />
    <ellipse cx={40} cy={56} rx={29} ry={12.8} fill={c.white} />
    <ellipse cx={41} cy={58} rx={20} ry={8} fill={c.coconutShade} />
    <path d="M21.5 57C24 48 56 47 60.5 57 52 53 30 53 21.5 57z" fill={c.coconutDark} />
  </>
);
