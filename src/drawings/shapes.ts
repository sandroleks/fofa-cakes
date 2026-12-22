/** Paths for the drawings. Cakes are seen from a little above, so every circle on them is a flat ellipse. */

/** The middle of the plate, and how wide and how flat a round cake is. */
export const X = 100;
export const RX = 67;
export const RY = 18;

const n = (value: number) => String(Math.round(value * 10) / 10);
const cos = (angle: number) => Math.cos((angle * Math.PI) / 180);
const sin = (angle: number) => Math.sin((angle * Math.PI) / 180);

/** A point on the edge of a round cake. 0 is right, 90 the front, 180 left. */
const at = (angle: number, y: number, rx = RX, ry = RY): [number, number] => [X + rx * cos(angle), y + ry * sin(angle)];
const p = ([x, y]: readonly [number, number]) => `${n(x)} ${n(y)}`;

/** The front of a round cake from height `y1` down to `y2`, from the angle `from` to `to`. */
export function wall(y1: number, y2: number, from = 180, to = 0, rx = RX, ry = RY): string {
  return `M${p(at(from, y1, rx, ry))}A${rx} ${ry} 0 0 0 ${p(at(to, y1, rx, ry))}L${p(at(to, y2, rx, ry))}A${rx} ${ry} 0 0 1 ${p(at(from, y2, rx, ry))}Z`;
}

/** The top of a round cake with a slice taken out between two angles. */
export function cutTop(y: number, left: number, right: number, rx = RX, ry = RY): string {
  return `M${X} ${n(y)}L${p(at(right, y, rx, ry))}A${rx} ${ry} 0 1 0 ${p(at(left, y, rx, ry))}Z`;
}

/** What shows inside where a slice was taken out: from the middle to the edge, `y1` down to `y2`. */
export function inside(angle: number, y1: number, y2: number, rx = RX, ry = RY): string {
  return `M${X} ${n(y1)}L${p(at(angle, y1, rx, ry))}L${p(at(angle, y2, rx, ry))}L${X} ${n(y2)}Z`;
}

/** Glaze running down from the edge: one drip for each length, side by side. */
export function drips(y: number, lengths: readonly number[], lip = 5, from = 180, to = 0, rx = RX, ry = RY): string {
  const step = (to - from) / lengths.length;
  let path = `M${p(at(from, y - 1, rx, ry))}L${p(at(from, y + lip, rx, ry))}`;
  let [x0, y0] = at(from, y + lip, rx, ry);
  const curve = ([x, y1]: [number, number]) => {
    const wide = x - x0;
    path += `C${n(x0 + wide * 0.7)} ${n(y0)} ${n(x0 + wide * 0.3)} ${n(y1)} ${n(x)} ${n(y1)}`;
    [x0, y0] = [x, y1];
  };
  lengths.forEach((length, index) => {
    curve(at(from + step * (index + 0.5), y + lip + length, rx, ry));
    curve(at(from + step * (index + 1), y + lip, rx, ry));
  });
  return `${path}L${p(at(to, y - 1, rx, ry))}A${rx} ${ry} 0 0 1 ${p(at(from, y - 1, rx, ry))}Z`;
}

/** Many small round things in one path: [x, y, radius] each. */
export function dots(list: readonly (readonly [number, number, number])[], flat = 1): string {
  return list
    .map(([x, y, r]) => `M${n(x - r)} ${n(y)}a${n(r)} ${n(r * flat)} 0 1 0 ${n(2 * r)} 0a${n(r)} ${n(r * flat)} 0 1 0 ${n(-2 * r)} 0`)
    .join('');
}

/** Always the same "chance" for the same number, from 0 to 1. */
const chance = (i: number) => {
  const wave = Math.sin(i * 127.1 + 11.7) * 43758.5453;
  return wave - Math.floor(wave);
};

/** Crumbs all over the front of a round cake, the same ones each time. */
export function crumbs(y1: number, y2: number, count: number, size: number, from = 170, to = 10, seed = 1): string {
  const list: [number, number, number][] = [];
  for (let i = 0; i < count; i += 1) {
    const across = (i + chance(i + seed * 50)) / count;
    const down = chance(i * 3 + seed * 91);
    const [x, y] = at(from + (to - from) * across, y1 + (y2 - y1) * down);
    list.push([x, y, size * (0.7 + 0.6 * ((i * 0.37) % 1))]);
  }
  return dots(list, 0.85);
}

/** Crumbs on the flat top of a round cake. */
export function crumbsOnTop(y: number, count: number, size: number, reach = 0.92, seed = 1): string {
  const list: [number, number, number][] = [];
  for (let i = 0; i < count; i += 1) {
    const out = Math.sqrt((i + 0.5) / count) * reach;
    const [x, y1] = at((i + seed) * 137.5, 0, RX * out, RY * out);
    list.push([x, y + y1, size * (0.7 + 0.6 * ((i * 0.37) % 1))]);
  }
  return dots(list, 0.7);
}
