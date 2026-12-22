import { c } from '../palette';
import { faces, plate, type Box } from '../parts';

const { left, right, top } = faces({ l: [30, 68], f: [102, 95], r: [170, 68], h: 42 } satisfies Box);
const SHEETS = [0, 1, 2, 3, 4, 5, 6];

/** One crisp sheet, a little uneven, with the same height at both ends so that the corner meets. */
const sheet = (y: number, i: number) => {
  const d = (k: number) => [0.9, -0.8, 0.5, 1.1, -0.6, -1, 0.7][(i * 2 + k) % 7]!;
  return `M0 ${y}Q8 ${y + d(0)} 16 ${y + d(1)}T34 ${y + d(2)}T50 ${y + d(3)}T68 ${y + d(4)}T84 ${y + d(5)}L100 ${y}`;
};

const side = (
  <>
    <path d="M0 0H100V42H0z" fill={c.batter} />
    {SHEETS.map((i) => <path key={i} d={sheet(2.5 + i * 6.2, i)} stroke={i % 2 ? c.spongeDark : c.toast} strokeWidth={3.3} strokeLinecap="round" fill="none" />)}
    <path d={SHEETS.map((i) => sheet(1.6 + i * 6.2, i)).join('')} stroke={c.orangeFlesh} strokeWidth={1} fill="none" />
  </>
);

/** Thin crisp sheets with custard between them, and crumbs and sugar on top. */
export default () => (
  <>
    {plate(74, -1)}
    <g transform={left}>{side}</g>
    <g transform={right}>{side}<path d="M0 0H100V42H0z" fill={c.shadow} opacity={0.14} /></g>
    <g transform={top}>
      <path d="M-1.5-1.5Q20-4 40-1T80-2 101.5-1Q104 20 101 45T101.5 101.5Q80 104 55 101T-1 101.5Q-4 80-1 55T-1.5-1.5z" fill={c.crust} />
    </g>
    <path d="M44 68l8-4 5 3-7 4zM62 60l9-1 2 4-8 2zM82 53l7 0 2 4-9 1zM103 50l7 2-4 4-7-2zM125 57l8 1-3 4-7-1zM147 66l8 1-4 4-7-1zM60 74l9-2 2 5-8 1zM82 68l8-3 4 5-9 2zM106 63l7 1-2 5-8 0zM128 69l7 0-1 4-8 1zM84 82l8-2 3 5-7 1zM107 78l8 0-1 5-9 1zM99 89l7-1 3 3-7 2z" fill={c.toast} />
    <path d="M54 70l6-3 5 2-7 4zM74 64l7-1 2 4-7 2zM92 60l8-2 2 4-8 2zM114 55l7 1-3 4-7 0zM137 63l7 1-3 4-7 0zM73 77l7-3 4 4-8 2zM95 72l7 0-1 5-8 0zM116 69l7 2-5 4-6-2zM133 74l7 0-4 4-6 1zM94 84l7-3 4 3-7 3zM115 83l7-2 1 3-6 3z" fill={c.ivory} />
    <path d="M70 70l2 0M88 62l2 0M109 59l2 0M121 65l2 0M100 68l2 0M86 76l2 0M111 75l2 0M142 69l2 0M58 66l2 0M97 54l2 0M104 86l2 0M126 78l1 0" stroke={c.white} strokeWidth={2.8} strokeLinecap="round" />
    <path d="M34 118l3 1M170 113l5-1M158 123l4 0M56 129l4 1M148 128l2 0" stroke={c.toast} strokeWidth={3.2} strokeLinecap="round" />
  </>
);
