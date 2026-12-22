import type { ReactNode } from 'react';
import { c } from '../palette';
import { halfCoconut, halfPassionFruit, honeycomb, leaf, lemonSlice, orangeSlice, plate, raspberry, round, shine, smallBean, softCaramel, strawberryUp, swirl } from '../parts';
import { crumbs, dots, drips } from '../shapes';

const { LEFT, RIGHT } = round;

/** One cheesecake for every flavour: pale, on biscuit, with a slice gone. What is on top says which. */
const cheesecake = ([glaze, light, dark]: readonly [string, string, string], topping: ReactNode) => () => (
  <>
    {plate()}
    {round({
      y: 62,
      top: glaze,
      sides: [[62, 99, c.ivory], [98, 114, c.biscuit]],
      middle: [[62, 99, c.cream], [62, 68, glaze], [98, 114, c.biscuit]],
      over: (
        <>
          <path d={crumbs(101, 112, 26, 1.5, 177, 118)} fill={c.biscuitLight} />
          <path d={crumbs(101, 113, 18, 1.2, 177, 118, 7) + crumbs(101, 113, 8, 1.2, 34, 4)} fill={c.biscuitDark} />
          <path d={drips(62, [11, 19, 9, 15], 6, 180, LEFT) + drips(62, [16, 9], 6, RIGHT, 0)} fill={glaze} />
        </>
      ),
    })}
    <path d="M105 101l2 .5M113 106l2 .5M121 105l3 .7M128 111l2 .5M137 109l3 .7M142 116l2 .5M117 111l2 .5" stroke={c.biscuitDark} strokeWidth={2.2} strokeLinecap="round" />
    <path d="M110 108l2 .5M124 109l2 .5M130 106.5l2 .5M145 111l2 .5" stroke={c.biscuitLight} strokeWidth={2.2} strokeLinecap="round" />
    {shine(59, light, 0.9)}
    <ellipse cx={102} cy={53} rx={34} ry={6} fill={dark} opacity={0.4} />
    {topping}
  </>
);

export const lemonCheesecake = cheesecake([c.lemon, c.butterPale, c.lemonDark], (
  <>
    {leaf(123, 44, 1.05, -30)}
    {leaf(78, 45, 1, 208, c.leafLight)}
    {lemonSlice(100, 39, 1.05, 0.95)}
    {lemonSlice(79, 53, 1.05, 0.5, 20)}
    {lemonSlice(122, 53, 1.05, 0.5, 40)}
  </>
));

export const orangeCheesecake = cheesecake([c.orangeLight, c.paperLight, c.orangeDark], (
  <>
    {leaf(123, 44, 1.05, -30)}
    {leaf(78, 45, 1, 208, c.leafLight)}
    {orangeSlice(100, 39, 1.05, 0.95)}
    {orangeSlice(79, 53, 1.05, 0.5, 20)}
    {orangeSlice(122, 53, 1.05, 0.5, 40)}
  </>
));

export const passionCheesecake = cheesecake([c.passionPulp, c.butterPale, c.honeyDark], (
  <>
    <path d="M56 62l2 1M66 68l2-1M71 60l2 1M139 57l2 1M148 63l2-1M108 57l2 1M60 54l2-1M133 64l2 0M80 70l2 0" stroke={c.chocolateDark} strokeWidth={2.8} strokeLinecap="round" />
    {leaf(119, 38, 1.05, -24)}
    {halfPassionFruit(109, 43, 1.15, -8)}
    {halfPassionFruit(83, 51, 1.2, 6)}
  </>
));

export const chocolateCheesecake = cheesecake([c.chocolate, c.chocolateLight, c.chocolateDark], (
  <>
    <g transform="translate(0 4)">
      <path d="M96 27l10-12 7 5-9 13zM76 35l3-13 8 2-3 13zM119 33l5-12 8 4-6 12z" fill={c.chocolateLight} />
      <path d="M106 15l7 5-9 13-3-2zM87 24l-3 13-3-1 3-13zM132 25l-6 12-3-2 6-12z" fill={c.chocolateDark} />
    </g>
    {swirl(84, 53, 0.95)}
    {swirl(120, 52, 0.95)}
    {swirl(102, 48, 1)}
    <path d="M58 60l5-2M66 66l4 1M140 56l5 1M144 64l-4 1M134 62l4 1M74 60l3-2" stroke={c.mousseLight} strokeWidth={2} strokeLinecap="round" />
  </>
));

export const caramelCheesecake = cheesecake([c.caramel, c.caramelLight, c.caramelDark], (
  <>
    {softCaramel(83, 51, -6)}
    {softCaramel(120, 49, 8)}
    {softCaramel(101, 43, 2)}
    <path d="M60 61l3-1 1 2-3 1zM72 67l3 0 0 2-3 0zM138 56l3 1-1 2-3-1zM146 63l3 0-1 2-2 0z" fill={c.white} />
  </>
));

export const coconutCheesecake = cheesecake([c.white, c.sugarShade, c.coconutDark], (
  <>
    <path d="M52 60l5-2M62 67l5 1M65 52l5-2M76 70l5-1M140 57l5 1M148 64l4-1M134 65l4 1M72 60l4 1" stroke={c.meringueShade} strokeWidth={2.2} strokeLinecap="round" />
    {leaf(119, 36, 1.15, -14)}
    {leaf(80, 46, 1, 198, c.leafLight)}
    {halfCoconut(101, 41, 1.05, -10)}
  </>
));

export const coffeeCheesecake = cheesecake([c.mousse, c.mousseLight, c.mousseDark], (
  <>
    <path d={dots([[58, 60, 1.4], [66, 66, 1.3], [72, 58, 1.2], [80, 68, 1.4], [138, 56, 1.3], [146, 62, 1.4], [134, 63, 1.2], [62, 54, 1.2], [126, 58, 1.2], [90, 62, 1.2]])} fill={c.coffeeDark} />
    {swirl(82, 54, 1)}
    {swirl(120, 53, 1)}
    {swirl(101, 48, 1.05)}
    {smallBean(101, 26, 0.95, -16)}
    {smallBean(82, 33, 0.9, 14)}
    {smallBean(120, 32, 0.9, -24)}
  </>
));

export const honeyCheesecake = cheesecake([c.honey, c.honeyLight, c.honeyDark], honeycomb(100, 42));

export const raspberryCheesecake = cheesecake([c.raspberry, c.raspberryLight, c.raspberryDark], (
  <>
    {leaf(125, 45, 1.05, -20)}
    {leaf(77, 44, 1, 204, c.leafLight)}
    {raspberry(91, 39, 1.1, -10)}
    {raspberry(111, 39, 1.1, 10)}
    {raspberry(81, 51, 1.1, 10)}
    {raspberry(122, 51, 1.1, -10)}
    {raspberry(101, 50, 1.2)}
  </>
));

export const strawberryCheesecake = cheesecake([c.strawberry, c.strawberryLight, c.strawberryDark], (
  <>
    {leaf(127, 47, 1.05, -16)}
    {leaf(75, 46, 1, 202, c.leafLight)}
    {strawberryUp(88, 39, 1.05, -12)}
    {strawberryUp(114, 39, 1.05, 12)}
    {strawberryUp(78, 51, 1.05, -8)}
    {strawberryUp(124, 51, 1.05, 8)}
    {strawberryUp(101, 47, 1.25)}
  </>
));
