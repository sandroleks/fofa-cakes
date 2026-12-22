import { c } from '../palette';
import { leaf, plate, raspberry, swirl } from '../parts';
import { dots } from '../shapes';

/** Any cheesecake: one generous slice with cream and a raspberry. */
export default () => (
  <>
    {plate(66)}
    <path d="M30 84L142 98V112L30 98z" fill={c.biscuit} />
    <path d="M30 66L142 78V126L30 101z" fill={c.ivory} />
    <path d="M30 91L142 113V127L30 102z" fill={c.biscuit} />
    <path d="M142 78C156 74 167 64 169 52V100C167 113 156 123 142 127z" fill={c.crust} />
    <path d="M142 113C156 109 167 99 169 87V100C167 113 156 123 142 127z" fill={c.biscuitDark} />
    <path d={dots([[42, 97, 1.5], [56, 101, 1.7], [70, 102, 1.5], [84, 107, 1.7], [98, 108, 1.5], [112, 113, 1.7], [126, 114, 1.5], [136, 121, 1.5]])} fill={c.biscuitLight} />
    <path d={dots([[49, 101, 1.3], [63, 98, 1.4], [77, 107, 1.4], [91, 104, 1.4], [105, 113, 1.4], [119, 117, 1.4], [132, 116, 1.3]])} fill={c.biscuitDark} />
    <path d="M30 66L138 42C156 38 169 42 169 52 167 64 156 74 142 78z" fill={c.batter} />
    <path d="M30 66L142 78C156 74 167 64 169 52V56C167 68 156 78 142 82L30 70z" fill={c.ivoryShade} />
    {swirl(126, 63, 1.15)}
    {leaf(133, 40, 0.8, -20)}
    {raspberry(126, 35, 1.05)}
  </>
);
