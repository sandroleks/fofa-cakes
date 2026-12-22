import { c } from '../palette';
import { faces, plate, put, type Box } from '../parts';
import { dots } from '../shapes';

const { left, right, top } = faces({ l: [32, 70], f: [103, 96], r: [168, 70], h: 41 } satisfies Box);

const biscuits = (y: number) => [2, 26.5, 51, 75.5].map((x) => (
  <g key={x}>
    <rect x={x} y={y} width={22.5} height={11} rx={5} fill={c.biscuitLight} />
    <rect x={x} y={y + 5} width={22.5} height={6} rx={3} fill={c.biscuitDark} />
  </g>
));

const side = (
  <>
    <path d="M0 0H100V41H0z" fill={c.paperLight} />
    {biscuits(9)}
    {biscuits(27)}
    <path d="M0 0H100V4.5Q90 6.5 80 4.5T60 5T40 4.5T20 5.5T0 4.5z" fill={c.tiramisuTop} />
  </>
);

/** Coffee biscuits, mascarpone and a thick dusting of cocoa. */
export default () => (
  <>
    {plate(70, -1)}
    <g transform={left}>{side}</g>
    <g transform={right}>{side}<path d="M0 0H100V41H0z" fill={c.shadow} opacity={0.15} /></g>
    <g transform={top}>
      <rect width={100} height={100} rx={2} fill={c.cocoa} />
      <path d="M4 18Q30 4 60 8T96 30Q80 22 58 24T4 40z" fill={c.cocoaLight} opacity={0.45} />
    </g>
    <path d={dots([[62, 68, 1.5], [76, 64, 1.2], [88, 58, 1.5], [70, 76, 1.5], [84, 82, 1.3], [98, 86, 1.5], [112, 83, 1.3], [124, 76, 1.5], [136, 66, 1.3], [146, 70, 1.5], [118, 60, 1.3], [50, 70, 1.3], [106, 52, 1.3]])} fill={c.mousse} />
    <path d={dots([[56, 73, 1.2], [80, 72, 1.3], [92, 78, 1.2], [128, 68, 1.2], [110, 90, 1.2], [98, 53, 1.2], [138, 74, 1.2]])} fill={c.coffeeDark} />
    {put(94, 68, 1, -14, (
      <>
        <ellipse cx={1} cy={3} rx={9} ry={5} fill={c.chocolateDark} opacity={0.4} />
        <ellipse rx={9} ry={6} fill={c.chocolateDark} />
        <path d="M-8 1c4-4 7 1 10-1s4-2 6-2" stroke={c.milkChocolate} strokeWidth={1.5} strokeLinecap="round" fill="none" />
      </>
    ))}
    {put(112, 71, 1, 32, (
      <>
        <ellipse cx={1} cy={3} rx={9} ry={5} fill={c.chocolateDark} opacity={0.4} />
        <ellipse rx={9} ry={6} fill={c.chocolate} />
        <path d="M-8 1c4-4 7 1 10-1s4-2 6-2" stroke={c.milkChocolate} strokeWidth={1.5} strokeLinecap="round" fill="none" />
      </>
    ))}
  </>
);
