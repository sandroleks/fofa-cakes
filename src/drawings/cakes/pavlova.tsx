import { c } from '../palette';
import { blueberry, leaf, plate, raspberry, strawberryUp } from '../parts';

/** A soft white nest of meringue with cream and berries. */
export default () => (
  <>
    {plate(74, 2)}
    <path d="M30 104C24 94 30 84 40 85 42 76 54 73 62 77 72 70 86 70 94 74 106 69 120 70 128 76 138 72 152 76 156 85 168 84 176 94 170 104 176 114 164 122 152 121 146 129 128 131 118 128 106 133 90 133 80 128 68 132 52 129 46 121 34 121 26 113 30 104z" fill={c.milk} />
    <path d="M170 104C176 114 164 122 152 121 146 129 128 131 118 128 106 133 90 133 80 128 68 132 52 129 46 121 34 121 26 113 30 104 38 113 50 108 56 113 66 120 80 113 90 118 102 123 112 113 124 116 136 118 142 108 152 110 160 111 166 107 170 104z" fill={c.meringueShade} />
    <path d="M44 90c3-7 12-8 18-4M72 81c7-5 16-4 21 0M106 81c6-4 14-4 19 1M136 85c6-3 12-1 14 5M50 101c6 3 12 1 16 5M88 107c8 3 14-1 20 0M130 103c6 2 12-1 16-1" stroke={c.meringueShade} strokeWidth={2.2} strokeLinecap="round" fill="none" />
    <ellipse cx={100} cy={84} rx={52} ry={14} fill={c.meringueShade} />
    <path d="M50 80C50 68 62 66 70 67 76 57 92 55 100 60 110 54 126 57 131 67 142 66 151 71 150 81 150 90 140 91 135 95 128 91 124 99 117 98 110 92 104 101 96 98 88 94 82 100 75 96 70 90 62 97 58 91 52 90 50 86 50 80z" fill={c.white} />
    {leaf(128, 58, 1.05, -25)}
    {leaf(76, 58, 0.95, 208, c.leafLight)}
    {strawberryUp(87, 57, 1.25, -20)}
    {strawberryUp(113, 57, 1.25, 20)}
    {raspberry(100, 49, 1.2)}
    {blueberry(68, 73, 1.05)}
    {raspberry(82, 76, 1.25, 8)}
    {strawberryUp(102, 74, 1.25, 4)}
    {raspberry(121, 77, 1.2, -10)}
    {blueberry(136, 74, 1.05, 40)}
  </>
);
