import { c } from '../palette';
import { blueberry, leaf, plate, put, raspberry, strawberryUp } from '../parts';
import { wall, X } from '../shapes';

const FOLDS = [172, 160, 148, 136, 124, 112, 100, 88, 76, 64, 52, 40, 28, 16];

const kiwi = (x: number, y: number, size: number) => (
  <g transform={`translate(${x} ${y}) scale(${size} ${size * 0.72})`}>
    <circle cy={2} r={12} fill={c.stalk} />
    <circle r={12} fill={c.kiwiLight} />
    <circle r={9} fill={c.kiwi} />
    <circle r={3.6} fill={c.kiwiPale} />
    <path d="M0-6.5v1.5M0 5v1.5M-6.5 0h1.5M5 0h1.5M-4.6-4.6l1 1M3.6 3.6l1 1M4.6-4.6l-1 1M-3.6 3.6l-1 1" stroke={c.kiwiSeed} strokeWidth={1.7} strokeLinecap="round" />
  </g>
);

/** Crisp pastry, custard and shiny fruit. */
export default () => (
  <>
    {plate(76, 2)}
    <path d={wall(84, 113, 180, 0, 70, 18)} fill={c.spongeDark} />
    <path d={FOLDS.map((a) => wall(86, 113, a, a - 6, 70, 18)).join('')} fill={c.orangeFlesh} />
    <path d={wall(84, 113, 40, 0, 70, 18)} fill={c.shadow} opacity={0.12} />
    <ellipse cx={X} cy={84} rx={73} ry={20} fill={c.crustDark} />
    <ellipse cx={X} cy={82.5} rx={73} ry={20} fill={c.crust} />
    <ellipse cx={X} cy={83.5} rx={65} ry={16} fill={c.toast} />
    <ellipse cx={X} cy={84.5} rx={64} ry={15} fill={c.custard} />
    {leaf(144, 68, 1, -20)}
    {strawberryUp(70, 65, 1.2, -30)}
    {strawberryUp(100, 60, 1.25, -2)}
    {strawberryUp(130, 65, 1.2, 25)}
    {blueberry(84, 68, 1.05)}
    {blueberry(116, 68, 1.05, 40)}
    {kiwi(55, 80, 1.05)}
    {kiwi(145, 81, 1.05)}
    {raspberry(76, 82, 1.2, 8)}
    {raspberry(125, 83, 1.2, -8)}
    {kiwi(100, 85, 1.25)}
    {blueberry(87, 92, 0.95, 20)}
    {blueberry(114, 92, 0.95, 70)}
    {put(0, 0, 1, 0, <path d="M46 76c3-3 6-4 10-4M94 79c4-2 8-2 11-1" stroke={c.white} strokeWidth={2} strokeLinecap="round" opacity={0.6} fill="none" />)}
  </>
);
