import { c } from '../palette';
import { faces, plate, put, walnutHalf, type Box } from '../parts';
import { dots } from '../shapes';

const HOLES: [number, number, number][] = [[12, 12, 2], [30, 9, 1.4], [48, 15, 2], [66, 10, 1.5], [84, 14, 2], [22, 19, 1.3], [58, 20, 1.5], [76, 19, 1.3]];

const square = (box: Box) => {
  const { left, right, top } = faces(box);
  const side = (
    <>
      <path d={`M0-1H100V${box.h - 4}Q100 ${box.h} 96 ${box.h}H4Q0 ${box.h} 0 ${box.h - 4}z`} fill={c.coffeeDark} />
      <path d={dots(HOLES)} fill={c.chocolateDark} />
      <path d="M8 16h5M38 13h6M70 16h5M90 9h4" stroke={c.cocoa} strokeWidth={2} strokeLinecap="round" />
      <path d="M0-1H100V4Q90 6 82 4T64 5T44 4T22 5.5T0 4z" fill={c.milkChocolate} />
    </>
  );
  return (
    <>
      <g transform={left}>{side}</g>
      <g transform={right}>{side}<path d={`M0-1H100V${box.h - 4}Q100 ${box.h} 96 ${box.h}H4Q0 ${box.h} 0 ${box.h - 4}z`} fill={c.shadow} opacity={0.25} /></g>
      <g transform={top}>
        <rect x={-1} y={-1} width={102} height={102} rx={6} fill={c.brownie} />
        <path d="M6 10Q30 2 56 7T95 14Q70 16 50 20T6 26z" fill={c.mousse} opacity={0.7} />
        <path d="M4 46L22 40 34 52 52 44 62 58 82 50 97 56M34 52L30 74 42 96M62 58L66 80 58 98M22 40L18 22M82 50L84 28M66 80L88 84" stroke={c.coffeeDark} strokeWidth={2} fill="none" strokeLinejoin="round" strokeLinecap="round" />
      </g>
    </>
  );
};

/** Two squares with a thin crackled top. */
export default () => (
  <>
    {plate(66, -1)}
    {square({ l: [40, 90], f: [104, 112], r: [164, 90], h: 23 })}
    <path d="M40 82L96 103 156 84 156 88 104 108 42 88z" fill={c.shadow} opacity={0.28} />
    {square({ l: [36, 60], f: [96, 83], r: [158, 62], h: 23 })}
    {walnutHalf(86, 61, 1, -8)}
    {walnutHalf(110, 57, 0.95, 16)}
    {put(0, 0, 1, 0, <path d="M30 116l3 1M172 116l4-1M46 126l2 1M164 125l2 0" stroke={c.coffeeDark} strokeWidth={3} strokeLinecap="round" />)}
  </>
);
