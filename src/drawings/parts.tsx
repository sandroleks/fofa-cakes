import type { ReactNode } from 'react';
import { c } from './palette';
import { cutTop, dots, inside, RX, RY, wall, X } from './shapes';

/** Puts a part somewhere: its middle, its size, and how far it is turned. */
export function put(x: number, y: number, size: number, turn: number, children: ReactNode) {
  const more = (size === 1 ? '' : ` scale(${size})`);
  return <g transform={`translate(${x} ${y})${turn === 0 ? '' : ` rotate(${turn})`}${more}`}>{children}</g>;
}

/** The plate under every cake, with the shadow of what stands on it. */
export function plate(shadow = 73, y = 0) {
  return (
    <>
      <ellipse cx={X} cy={130} rx={88} ry={18} fill={c.shadow} opacity={0.12} />
      <ellipse cx={X} cy={125} rx={90} ry={20} fill={c.plateEdge} />
      <ellipse cx={X} cy={122.5} rx={90} ry={20} fill={c.plate} />
      <ellipse cx={X} cy={122} rx={74} ry={14.5} fill={c.plateWell} />
      <ellipse cx={X + 5} cy={121 + y} rx={shadow} ry={shadow * 0.2} fill={c.shadow} opacity={0.12} />
    </>
  );
}

type Layer = readonly [from: number, to: number, colour: string];

/** Where a slice is missing, so that you can see inside. */
const LEFT = 114;
const RIGHT = 38;

/**
 * A round cake. `sides` are the layers you see from outside and `middle` those you see
 * where a slice was taken out; without `middle` the cake is whole.
 * `over` is drawn on the sides before the shadow falls on them, `glaze` after it.
 */
export function round({ y, bottom = 114, top, sides, middle, over, rx = RX, ry = RY }: {
  y: number;
  bottom?: number;
  top: string;
  sides: readonly Layer[];
  middle?: readonly Layer[];
  over?: ReactNode;
  rx?: number;
  ry?: number;
}) {
  const parts: [number, number][] = middle ? [[180, LEFT], [RIGHT, 0]] : [[180, 0]];
  return (
    <>
      {middle && (
        <>
          {middle.map(([from, to, colour], i) => (
            <path key={i} d={inside(RIGHT, from, to, rx, ry) + inside(LEFT, from, to, rx, ry)} fill={colour} stroke={colour} strokeWidth={0.4} />
          ))}
          <path d={inside(LEFT, y, bottom, rx, ry)} fill={c.shade} opacity={0.2} />
        </>
      )}
      {sides.map(([from, to, colour], i) => (
        <path key={i} d={parts.map(([a, b]) => wall(from, to, a, b, rx, ry)).join('')} fill={colour} />
      ))}
      {over}
      <path d={wall(y, bottom, 164, 142, rx, ry)} fill={c.white} opacity={0.12} />
      {(middle ? [RIGHT, 20] : [68, 50, 34, 18]).map((angle) => (
        <path key={angle} d={wall(y, bottom, angle, 0, rx, ry)} fill={c.shade} opacity={0.06} />
      ))}
      {middle ? <path d={cutTop(y, LEFT, RIGHT, rx, ry)} fill={top} /> : <ellipse cx={X} cy={y} rx={rx} ry={ry} fill={top} />}
    </>
  );
}
round.LEFT = LEFT;
round.RIGHT = RIGHT;

/** The light on a shiny top. */
export const shine = (y: number, colour: string, opacity = 0.75) => (
  <path d={`M52 ${y}c2-8 22-12 42-11 5 .5 5 4 0 4.5-16 1-24 3-32 8-5 3-11 3-10-1.5z`} fill={colour} opacity={opacity} />
);

export function raspberry(x: number, y: number, size = 1, turn = 0) {
  return put(x, y, size, turn, (
    <>
      <path d="M-8.5-2C-8.5-9 8.5-9 8.5-2 8.5 4 4 9.5 0 9.5S-8.5 4-8.5-2z" fill={c.raspberryDark} />
      <path d={dots([[-4.6, -4, 2.7], [0, -5, 2.7], [4.6, -4, 2.6], [-6, 0.2, 2.4], [-1.9, -0.2, 2.6], [2.5, -0.2, 2.6], [6.2, 0.3, 2.1], [-3.9, 4, 2.4], [0.3, 4.3, 2.5], [4.2, 4, 2.1], [0, 7.8, 1.8]])} fill={c.raspberry} />
      <path d={dots([[-5.4, -4.8, 1.1], [-0.8, -5.9, 1.1], [-6.7, -0.6, 0.9], [-2.7, -1, 1.1], [1.7, -1, 0.9], [-4.5, 3.2, 0.9], [-0.4, 3.5, 0.8]])} fill={c.raspberryLight} />
    </>
  ));
}

export function strawberry(x: number, y: number, size = 1, turn = 0) {
  return put(x, y, size, turn, (
    <>
      <path d="M0 12C-6 11-11 3-10-3.5-9-9-3.5-9.5 0-8c3.5-1.5 9-1 10 4.5C11 3 6 11 0 12z" fill={c.strawberry} />
      <path d="M0 12C6 11 11 3 10-3.5 9.5-6.5 7.5-8 5.5-8.7 7.5 0 5 7 0 12z" fill={c.strawberryDark} opacity={0.55} />
      <path d="M-7.8-3c.2-2.5 1.6-3.7 3.2-3.9 1.3 0 1.2 1.2.2 1.8-1.2.8-1.6 1.8-1.8 3-.3 1.4-1.7 1-1.6-.9z" fill={c.strawberryLight} />
      <path d="M-4 0v1.6M0-3.5v1.6M4 0v1.6M-1.8 4.5v1.6M2.3 4.5v1.6M-5.8 3.5v1.2M7 -3v1.4" stroke={c.lemonLight} strokeWidth={1.1} strokeLinecap="round" />
      <path d="M0-6.5c-2 2.5-5 2.5-7 .8 1.2-.6 1.8-1.5 2.2-2.5-1.8 0-3-.6-3.8-1.7 2.5-1 5-.9 6.8.2l.4-3c.8-.6 1.6-.6 2.2 0l.4 3c2-1 4.3-1.2 6.4-.2-.8 1.2-2 1.7-3.6 1.7.4 1 1 1.9 2.2 2.5C4.5-3.8 1.8-4 0-6.5z" fill={c.leaf} />
    </>
  ));
}

/** A strawberry standing on its cut side, with the tip up. */
export function strawberryUp(x: number, y: number, size = 1, turn = 0) {
  return put(x, y, size, turn, (
    <>
      <path d="M0-12C6-11 11-3 10 4 8.5 9.5-8.5 9.5-10 4-11-3-6-11 0-12z" fill={c.strawberry} />
      <path d="M0-12C6-11 11-3 10 4 9 7.5 3 8.5-2 8 6 5 7-3 0-12z" fill={c.strawberryDark} opacity={0.5} />
      <path d="M-7.5 1.5C-7.5-2.5-5.5-6-3.2-7.5-2-8-1.4-7-2.2-6-4-4-5-1.5-5.2 1.2-5.4 3-7.4 3.3-7.5 1.5z" fill={c.strawberryLight} />
      <path d="M-3.5-1.5v1.6M.5-6v1.6M3.5-1v1.6M-.5 3v1.6M-5.5 4.5v1.3M5 4v1.5M7.3 1v1.3" stroke={c.lemonLight} strokeWidth={1.2} strokeLinecap="round" />
    </>
  ));
}

export function blueberry(x: number, y: number, size = 1, turn = 0) {
  return put(x, y, size, turn, (
    <>
      <circle r={7} fill={c.blueberry} />
      <path d="M5-4.9A7 7 0 0 1-4.9 5C1 5 5 1 5-4.9z" fill={c.blueberryDark} opacity={0.75} />
      <path d="M0-4.4l1.2 1.5 1.9-.4-.4 1.9 1.5 1.2-1.8.8.2 1.9-1.8-.7L-.5 3.2l-.8-1.8-1.9.1.7-1.8L-4-1.5l1.8-.6-.1-1.9 1.7.8z" fill={c.blueberryDark} />
      <path d="M-5.3-1.5c.3-1.8 1.4-3 2.7-3.5" stroke={c.blueberryLight} strokeWidth={1.5} strokeLinecap="round" fill="none" />
    </>
  ));
}

export function cherry(x: number, y: number, size = 1, stem = true) {
  return put(x, y, size, 0, (
    <>
      <circle r={7.5} fill={c.cherry} />
      <path d="M5.5-5.1A7.5 7.5 0 0 1-5.1 5.5C2 6 6 1 5.5-5.1z" fill={c.cherryDark} opacity={0.6} />
      <ellipse cx={-3} cy={-3} rx={2.2} ry={1.5} transform="rotate(-40 -3 -3)" fill={c.white} opacity={0.65} />
      {stem && <path d="M0-6c0-6 2-10 7-13" stroke={c.leafDark} strokeWidth={1.5} strokeLinecap="round" fill="none" />}
    </>
  ));
}

/** A leaf that starts here and points to the right. */
export function leaf(x: number, y: number, size = 1, turn = 0, colour: string = c.leaf) {
  return put(x, y, size, turn, (
    <>
      <path d="M0 0C3-7 11-8.5 18-3 13 4 5 5 0 0z" fill={colour} />
      <path d="M0 0c6-3 12-3.5 18-3" stroke={c.white} strokeWidth={0.9} opacity={0.45} fill="none" />
    </>
  ));
}

/** A swirl of cream from a piping bag, standing here. */
export function swirl(x: number, y: number, size = 1, colour: string = c.white, shade: string = c.creamShade) {
  return put(x, y, size, 0, (
    <>
      <path d="M-11-1.5C-13-7-6-10 0-10S13-7 11-1.5C9 3.5-9 3.5-11-1.5z" fill={colour} />
      <path d="M11-1.5C9 3.5-9 3.5-11-1.5-5 1 5 0 9.5-7 11.8-5.5 11.8-3.5 11-1.5z" fill={shade} />
      <path d="M-7.5-7.5C-9.5-12-4-14.5 0-14.5S9.5-12 7.5-7.5C6-4-6-4-7.5-7.5z" fill={colour} />
      <path d="M7.5-7.5C6-4-6-4-7.5-7.5-3-6 3-7.5 6-12.5 8.3-11 8.3-9.3 7.5-7.5z" fill={shade} />
      <path d="M-4.5-13C-6-17-1.5-18.5.8-23 2.5-20 6-16.5 4.5-13 3.5-10.5-3.5-10.5-4.5-13z" fill={colour} />
      <path d="M4.5-13C3.5-10.5-3.5-10.5-4.5-13-1-12 2.5-14 2.5-19 4.5-17 5.3-15 4.5-13z" fill={shade} />
    </>
  ));
}

const LEMON = [c.lemon, c.lemonDark, c.lemonLight] as const;
const ORANGE = [c.orange, c.orangeDark, c.orangeLight] as const;

/** A slice lying down, or standing if `flat` is near 1. */
const slice = ([skin, dark, flesh]: readonly [string, string, string]) => (x: number, y: number, size = 1, flat = 0.5, turn = 0) => (
  <g transform={`translate(${x} ${y}) scale(${size} ${Math.round(size * flat * 100) / 100}) rotate(${turn})`}>
    <circle cy={2.5} r={14} fill={dark} />
    <circle r={14} fill={skin} />
    <circle r={11.8} fill={c.white} />
    {segments(flesh)}
  </g>
);
export const lemonSlice = slice(LEMON);
export const orangeSlice = slice(ORANGE);

/** The six parts of a cut lemon or orange. */
export const segments = (colour: string) => (
  <path d="M0-1.8L-4.4-9.3A10.3 10.3 0 0 1 4.4-9.3zM1.6-.9L5.9-8.4A10.3 10.3 0 0 1 10.3-.9zM1.6.9H10.3A10.3 10.3 0 0 1 5.9 8.4zM0 1.8L4.4 9.3A10.3 10.3 0 0 1-4.4 9.3zM-1.6.9L-5.9 8.4A10.3 10.3 0 0 1-10.3.9zM-1.6-.9H-10.3A10.3 10.3 0 0 1-5.9-8.4z" fill={colour} stroke={colour} strokeWidth={0.8} strokeLinejoin="round" />
);

/** Half a walnut, seen from above. */
export function walnutHalf(x: number, y: number, size = 1, turn = 0, colour: string = c.nut) {
  return put(x, y, size, turn, (
    <>
      <path d="M-9.5 1C-11-3-7.5-5.5-6-5-5-8-1.5-7.5 0-6 1.5-7.5 5-8 6-5 7.5-5.5 11-3 9.5 1 10.5 4 7 6.5 5 5.5 3.5 7.5 1 7 0 5.5-1 7-3.5 7.5-5 5.5-7 6.5-10.5 4-9.5 1z" fill={colour} />
      <path d="M-9.5 1C-10.5 4-7 6.5-5 5.5-3.5 7.5-1 7 0 5.5 1 7 3.5 7.5 5 5.5 7 6.5 10.5 4 9.5 1 6 4 3 2.5 0 3.5-3 2.5-6 4-9.5 1z" fill={c.nutDark} opacity={0.7} />
      <path d="M0-5.5V5M-6-4.5C-3-4-4-1-6.5-1M-3 4.5C-3 2-5 2-7 2.5M6-4.5C3-4 4-1 6.5-1M3 4.5C3 2 5 2 7 2.5" stroke={c.nutDark} strokeWidth={1.2} strokeLinecap="round" fill="none" />
    </>
  ));
}

/** A square cake: corners left, front, right and back, and how high it is. */
export interface Box { l: [number, number]; f: [number, number]; r: [number, number]; h: number }

/** The three sides you see, each with its own flat coordinates: across from 0 to 100, down in real units. */
export function faces({ l, f, r }: Box) {
  const to = (a: [number, number], b: [number, number]) =>
    `matrix(${(b[0] - a[0]) / 100} ${(b[1] - a[1]) / 100} 0 1 ${a[0]} ${a[1]})`;
  return {
    left: to(l, f),
    right: to(f, r),
    /** Across from left to front, down from left to back, both from 0 to 100. */
    top: `matrix(${(f[0] - l[0]) / 100} ${(f[1] - l[1]) / 100} ${(r[0] - f[0]) / 100} ${(r[1] - f[1]) / 100} ${l[0]} ${l[1]})`,
  };
}

/** A pistachio in its open shell, lying on its side. */
export function pistachioNut(x: number, y: number, size = 1, turn = 0) {
  return put(x, y, size, turn, (
    <>
      <path d="M-10 0C-9-6 0-8.5 8-4 11-2 11 2 8 4 0 8.5-9 6-10 0z" fill={c.paperDark} />
      <path d="M-9 1C-4-4 5-4 10-1 10.5 1 9.5 3 8 4 0 7-6 5.5-9 1z" fill={c.pistachio} />
      <path d="M-8 2.5C-2-1 5-1 10 .5 10 2 9 3.4 8 4 0 7-5 6-8 2.5z" fill={c.pistachioNut} opacity={0.55} />
      <path d="M-10 0C-9-6 0-8.5 8-4 10 -3 10.5-1.5 10.3-.5 4-3.5-4-3-9.3 2.3-9.8 1.5-10 .8-10 0z" fill={c.creamShade} />
      <path d="M-10 0C-9.5 3-7.5 5-5 6 0 7.5 6 5.5 8 4 9.5 3 10 2 10.2 1 7 6 0 9.5-5.5 7.5-8.5 6.3-10 3.5-10 0z" fill={c.paperDark} />
    </>
  ));
}

/** Where an ingredient stands: its shadow on the ground. The drawings are 96 × 96. */
export const ground = (rx: number, x = 50, y = 84) => (
  <ellipse cx={x} cy={y} rx={rx} ry={Math.round(rx * 1.8) / 10} fill={c.shadow} opacity={0.12} />
);

/** A cube seen from above, standing with its lowest corner here. */
export const cube = (x: number, y: number, size: number, [top, left, right]: readonly [string, string, string]) => put(x, y, size, 0, (
  <>
    <path d="M-14-20L0-14V0L-14-6z" fill={left} stroke={left} strokeWidth={2.5} strokeLinejoin="round" />
    <path d="M14-20L0-14V0L14-6z" fill={right} stroke={right} strokeWidth={2.5} strokeLinejoin="round" />
    <path d="M0-26L14-20 0-14-14-20z" fill={top} stroke={top} strokeWidth={2.5} strokeLinejoin="round" />
  </>
));

/** A cut lemon or orange, facing us. */
export const halfFruit = (x: number, y: number, size: number, turn: number, [skin, dark, flesh]: readonly [string, string, string]) => put(x, y, size, turn, (
  <>
    <circle cx={1.2} cy={1.5} r={14.5} fill={dark} />
    <circle r={14} fill={skin} />
    <circle r={12.2} fill={c.cream} />
    {segments(flesh)}
    <path d="M-7.5-3.5l1.5-2M3 6l1.5-1" stroke={c.white} strokeWidth={1.4} strokeLinecap="round" />
  </>
));

// Things that lie on more than one cake.

/** A soft caramel. */
export const softCaramel = (x: number, y: number, turn: number) => put(x, y, 1, turn, (
  <>
    <path d="M-10-4L0-9 10-4V5L0 10-10 5z" fill={c.caramelDark} />
    <path d="M-10-4L0 1V10L-10 5z" fill={c.caramel} />
    <path d="M-10-4L0-9 10-4 0 1z" fill={c.caramelLight} />
  </>
));

/** Five cells of honeycomb, lying flat. */
const COMB = [[-17, 0], [0, -5.5], [17, 0], [-8.5, 7], [8.5, 7]]
  .map(([x, y]) => `M${x! - 8.5} ${y! - 2.5}l8.5-4 8.5 4v5l-8.5 4-8.5-4z`)
  .join('');
export const honeycomb = (x: number, y: number) => put(x, y, 1, 0, (
  <>
    <path d={COMB} transform="translate(0 5)" fill={c.honeyDark} stroke={c.honeyDark} strokeWidth={4} strokeLinejoin="round" />
    <path d={COMB} fill={c.honeyLight} stroke={c.honey} strokeWidth={4} strokeLinejoin="round" />
    <path d="M-20-2l5-3M-3-8l5-2.5M15-1l5-2.5" stroke={c.ivory} strokeWidth={2} strokeLinecap="round" />
  </>
));

export const halfCoconut = (x: number, y: number, size: number, turn: number) => put(x, y, size, turn, (
  <>
    <path d="M-22-3C-22 12-12 21 0 21S22 12 22-3z" fill={c.husk} />
    <path d="M22-3C22 12 12 21 0 21-2 21-4 20.8-6 20.2 6 18 14 9 15-3z" fill={c.huskDark} />
    <path d="M-17 6l3 5M-9 9l2 6M1 11v6M-14 1l1 3M8 8l-1 5" stroke={c.shell} strokeWidth={1.4} strokeLinecap="round" />
    <ellipse cy={-3} rx={22} ry={11} fill={c.shell} />
    <ellipse cy={-3} rx={19.5} ry={9} fill={c.white} />
    <ellipse cx={0.5} cy={-1.5} rx={13.5} ry={5.5} fill={c.coconutShade} />
    <path d="M-13-1.5C-12-6 10-7 14-1.5 8-4-6-4-13-1.5z" fill={c.coconutDark} />
  </>
));

export const smallBean = (x: number, y: number, size: number, turn: number) => put(x, y, size, turn, (
  <>
    <ellipse cx={1} cy={3} rx={9} ry={5} fill={c.chocolateDark} opacity={0.4} />
    <ellipse rx={9} ry={6} fill={c.chocolateDark} />
    <path d="M-8 1c4-4 7 1 10-1s4-2 6-2" stroke={c.milkChocolate} strokeWidth={1.5} strokeLinecap="round" fill="none" />
  </>
));

const FOLDS = [172, 160, 148, 136, 124, 112, 100, 88, 76, 64, 52, 40, 28, 16];

/** A crisp pastry case on its plate, filled up to the edge. */
export const pastryCase = (filling: string) => (
  <>
    {plate(76, 2)}
    <path d={wall(84, 113, 180, 0, 70, 18)} fill={c.spongeDark} />
    <path d={FOLDS.map((a) => wall(86, 113, a, a - 6, 70, 18)).join('')} fill={c.orangeFlesh} />
    <path d={wall(84, 113, 40, 0, 70, 18)} fill={c.shadow} opacity={0.12} />
    <ellipse cx={X} cy={84} rx={73} ry={20} fill={c.crustDark} />
    <ellipse cx={X} cy={82.5} rx={73} ry={20} fill={c.crust} />
    <ellipse cx={X} cy={83.5} rx={65} ry={16} fill={c.toast} />
    <ellipse cx={X} cy={84.5} rx={64} ry={15} fill={filling} />
  </>
);

export const almond = (x: number, y: number, size: number, turn: number) => put(x, y, size, turn, (
  <>
    <path d="M0-27C9-19 16-6 15 6 14 17 8 23 0 23S-14 17-15 6C-16-6-9-19 0-27z" fill={c.nut} />
    <path d="M0-27C9-19 16-6 15 6 14 17 8 23 0 23-4 23-7 21.7-9.5 19.5 6 18 10-4 0-27z" fill={c.nutDark} opacity={0.75} />
    <path d="M-10 2C-9.5-5-6.5-12-3-16M-4 14C-6 4-3-6-1-12M4 16C6 6 4-4 2-10" stroke={c.nutLight} strokeWidth={2} strokeLinecap="round" fill="none" />
  </>
));

export const hazelnut = (x: number, y: number, size: number, turn: number) => put(x, y, size, turn, (
  <>
    <path d="M0 21C-12 21-19 11-18-1-17-12-8-17 0-22 8-17 17-12 18-1 19 11 12 21 0 21z" fill={c.hazelnut} />
    <path d="M6-18C13-14 17.5-9 18-1 19 11 12 21 0 21-6 21-10.5 18.5-13.5 15 6 16 12-2 6-18z" fill={c.hazelnutDark} />
    <path d="M-11 2C-11-5-8-9-4-12" stroke={c.wood} strokeWidth={3.5} strokeLinecap="round" fill="none" />
    <path d="M-15.5 11C-8 6 8 6 15.5 11 13 17 7 21 0 21S-13 17-15.5 11z" fill={c.hazelnutPale} />
    <path d="M15.5 11C13 17 7 21 0 21-3 21-6 20.2-8.5 19 2 19 9 15 11 9 12.7 9.5 14.2 10.2 15.5 11z" fill={c.hazelnutShade} />
  </>
));

/** Half a passion fruit, cut side up. */
export const halfPassionFruit = (x: number, y: number, size: number, turn = 0) => put(x, y, size, turn, (
  <>
    <path d="M-15-1C-15 9-8 14 0 14S15 9 15-1z" fill={c.passion} />
    <path d="M15-1C15 9 8 14 0 14-2 14-4 13.7-6 13 4 12 10 6 10.5-1z" fill={c.passionDark} />
    <ellipse cy={-1} rx={15} ry={8.5} fill={c.passionRim} />
    <ellipse cy={-1} rx={12} ry={6.3} fill={c.passionPulp} />
    <path d="M-8-1.5l2-1M-4 2l2 .5M-2.5-4l2.2.3M1-1l2 .8M4-4.5l1.8.8M7-1l1.5 1M4 2.5l2-.6M-6 1l.8.8" stroke={c.chocolateDark} strokeWidth={2.2} strokeLinecap="round" />
    <path d="M-9-3.5c1.5-1.5 3.5-2.2 5.5-2.4" stroke={c.lemonLight} strokeWidth={1.3} strokeLinecap="round" fill="none" />
  </>
));

/** A round Maria biscuit, lying down. */
export const mariaBiscuit = (x: number, y: number, size = 1, turn = 0) => put(x, y, size, turn, (
  <>
    <ellipse cy={2.5} rx={15} ry={6.5} fill={c.toastDark} />
    <ellipse rx={15} ry={6.5} fill={c.toastLight} />
    <ellipse rx={12} ry={4.8} fill="none" stroke={c.toast} strokeWidth={1.1} strokeDasharray="2 2.2" />
    <path d="M-5-.5h.1M0-2h.1M5-.5h.1M0 1.6h.1" stroke={c.toastDark} strokeWidth={1.7} strokeLinecap="round" />
  </>
));

const ROWS: [number, number, number][] = [
  [28, 38, 7.7], [41, 35, 7.7], [55, 35, 7.7], [68, 38, 7.7], [21, 51, 7], [34, 49.5, 7.7], [48, 48.5, 7.9], [62, 49.5, 7.7], [75, 51, 7],
  [27.5, 63.5, 7.2], [41, 63, 7.7], [55, 63, 7.7], [68.5, 63.5, 7.2], [34.5, 75, 6.8], [48, 76.5, 7.2], [61.5, 75, 6.8], [48, 87, 5],
];

/** One big berry made of many small ones. */
export const bigBerry = ([colour, light, shade, dark]: readonly [string, string, string, string]) => (
  <>
    {ground(26, 50, 87)}
    <path d="M15 46C15 24 81 24 81 46 81 68 62 91 48 91 34 91 15 68 15 46z" fill={dark} />
    <path d={dots(ROWS)} fill={colour} />
    <path d={dots(ROWS.filter(([x]) => x > 61).map(([x, y, r]) => [x, y, r] as const))} fill={shade} />
    <path d={dots(ROWS.filter(([x]) => x < 61).map(([x, y]) => [x - 2.5, y - 2.8, 2.4] as const))} fill={light} />
    <path d="M48 24C42 34 34 36 25 32 29 30 32 27 32 24 27 24 23 22 21 18 30 15 38 17 44 20L46 9C47 7 50 7 51 9L52 20C58 17 67 15 75 18 73 22 69 24 64 24 65 27 67 30 71 32 62 36 53 34 48 24z" fill={c.leaf} />
    <path d="M48 24C53 34 62 36 71 32 67 30 65 27 64 24 69 24 73 22 75 18 67 19 57 20 48 24z" fill={c.leafDark} opacity={0.6} />
  </>
);
