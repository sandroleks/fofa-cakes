import type { ReactNode } from 'react';
import { c } from '../palette';
import { blueberry, halfPassionFruit, leaf, plate, raspberry, smallBean, softCaramel, swirl } from '../parts';
import { dots } from '../shapes';

/** How wide the inside of the glass is at a height: straight, then round towards the bottom. */
const half = (y: number) => (y < 100 ? 45 - (y - 40) * 0.075 : 40.5 - ((y - 100) ** 2) * 0.034);

/** What fills the glass between two heights. Its lower edge is curved, like the glass. */
const layer = (from: number, to: number, colour: string) => {
  const [a, b] = [half(from), half(to)];
  const mid = (from + to) / 2;
  const m = 2 * half(mid) - (a + b) / 2;
  const curve = (w: number) => Math.round(w * 2) / 10;
  const x = (w: number) => Math.round(w * 10) / 10;
  return (
    <path
      key={from}
      d={`M${x(100 - a)} ${from}Q${x(100 - m)} ${mid} ${x(100 - b)} ${to}A${x(b)} ${curve(b)} 0 0 0 ${x(100 + b)} ${to}Q${x(100 + m)} ${mid} ${x(100 + a)} ${from}z`}
      fill={colour}
    />
  );
};

/** Something soft in a glass. `layers` go from the top down: where each begins, and its colour. */
const glass = (layers: readonly (readonly [number, string])[], [top, light]: readonly [string, string], topping: ReactNode) => () => (
  <>
    {plate(50, 1)}
    <path d="M52 42C53 70 55 96 59 107 63 119 74 127 100 127S137 119 141 107C145 96 147 70 148 42z" fill={c.glass} opacity={0.9} />
    {layers.map(([from, colour], i) => layer(from, layers[i + 1]?.[0] ?? 117, colour)).reverse()}
    <path d="M126 50C126 82 122 108 108 126 126 125 137 118 141 107 145 96 147 70 148 42z" fill={c.shade} opacity={0.13} />
    <ellipse cx={100} cy={57} rx={43.5} ry={10} fill={light} />
    <ellipse cx={100} cy={58} rx={41} ry={8.6} fill={top} />
    <path d="M52 42a48 11 0 0 1 96 0" stroke={c.white} strokeWidth={2.4} fill="none" opacity={0.75} />
    {topping}
    <path d="M52 42a48 11 0 0 0 96 0" stroke={c.white} strokeWidth={2.6} fill="none" />
    <path d="M62 62C62.5 80 64 95 68 105" stroke={c.white} strokeWidth={5} strokeLinecap="round" opacity={0.55} fill="none" />
    <path d="M72 67C72.5 76 73 82 74 87" stroke={c.white} strokeWidth={2.5} strokeLinecap="round" opacity={0.45} fill="none" />
  </>
);

/** Panna cotta or a pale mousse: nothing on it that isn't in it. */
export const mousse = glass([[57, c.batter]], [c.milk, c.white], (
  <>
    <path d={dots([[70, 58, 0.9], [128, 60, 0.9], [120, 54, 0.8], [77, 63, 0.8], [116, 64, 0.9], [82, 52, 0.8], [134, 57, 0.8]])} fill={c.vanillaPod} />
    <ellipse cx={104} cy={59} rx={24} ry={5.5} fill={c.shade} opacity={0.14} />
    <path d="M118 47L139 15" stroke={c.toastDark} strokeWidth={8} strokeLinecap="round" />
    <path d="M117 46L138 14" stroke={c.toastLight} strokeWidth={5.5} strokeLinecap="round" />
    <path d="M119.5 47l3-6.5M126 37l3-6.5M132.5 27l3-6.5" stroke={c.toast} strokeWidth={2.5} strokeLinecap="round" />
    {leaf(104, 34, 1.05, -34)}
    {leaf(90, 34, 1, 214, c.leafLight)}
    {swirl(97, 57, 1.5)}
  </>
));

export const berryMousse = glass([[57, c.raspberry], [70, c.batter], [98, c.pink]], [c.raspberry, c.raspberryLight], (
  <>
    {leaf(120, 32, 1.15, -30)}
    {leaf(80, 34, 1, 208, c.leafLight)}
    {blueberry(79, 45, 1.25)}
    {raspberry(101, 31, 1.35, -6)}
    {blueberry(123, 44, 1.25, 40)}
    {raspberry(89, 48, 1.3, 10)}
    {raspberry(112, 49, 1.3, -10)}
  </>
));

export const chocolateMousse = glass([[57, c.mousse], [82, c.chocolate]], [c.mousse, c.mousseLight], (
  <>
    <ellipse cx={104} cy={59} rx={26} ry={5.5} fill={c.chocolateDark} opacity={0.3} />
    <path d="M113 50L119 16 137 21 128 52z" fill={c.chocolateLight} />
    <path d="M131 19.3L137 21 128 52 122 51z" fill={c.chocolateDark} />
    {swirl(96, 57, 1.6)}
    <path d="M88 42l4-2M99 48l4-1M90 53l4 1M96 31l3-2M103 38l3 1M83 51l2-2" stroke={c.chocolate} strokeWidth={2.3} strokeLinecap="round" />
    <path d="M68 56l4 1M76 62l4 1M130 59l4-1M121 64l4-1" stroke={c.chocolateDark} strokeWidth={2.2} strokeLinecap="round" />
  </>
));

export const caramelMousse = glass([[57, c.caramelLight], [68, c.toastLight], [100, c.caramel]], [c.caramelLight, c.crustLight], (
  <>
    <ellipse cx={104} cy={59} rx={28} ry={5.5} fill={c.caramelDark} opacity={0.4} />
    {softCaramel(121, 48, 8)}
    {swirl(94, 57, 1.5)}
    <path d="M84 45C88 49 92 43 96 46S103 44 105 41M87 34C91 37 96 32 100 33" stroke={c.caramel} strokeWidth={2.6} strokeLinecap="round" fill="none" />
  </>
));

export const passionMousse = glass([[57, c.passionPulp], [70, c.butterPale]], [c.passionPulp, c.lemonLight], (
  <>
    <path d="M66 57l2 1M74 62l2 0M84 65l2-1M128 61l2-1M134 56l1 1M116 65l2 0M72 53l2 0" stroke={c.chocolateDark} strokeWidth={2.8} strokeLinecap="round" />
    {leaf(118, 33, 1.15, -28)}
    {leaf(80, 36, 1, 206, c.leafLight)}
    {halfPassionFruit(100, 41, 1.6, -10)}
  </>
));

export const coffeeMousse = glass([[57, c.batter], [74, c.mousseLight], [97, c.coffee]], [c.cream, c.white], (
  <>
    <ellipse cx={104} cy={59} rx={26} ry={5.5} fill={c.shade} opacity={0.2} />
    {swirl(100, 57, 1.6)}
    {smallBean(100, 21, 1.05, -14)}
    <path d={dots([[70, 57, 1.3], [78, 63, 1.2], [128, 60, 1.3], [120, 65, 1.2], [133, 55, 1.1], [73, 52, 1.1]])} fill={c.coffeeDark} />
  </>
));
