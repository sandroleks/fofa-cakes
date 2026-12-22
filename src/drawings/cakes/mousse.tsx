import { c } from '../palette';
import { blueberry, leaf, plate, raspberry } from '../parts';

/** Panna cotta or mousse: soft cream and berry jelly in a glass, with berries. */
export default () => (
  <>
    {plate(52, 1)}
    <path d="M54 44L64 119C67 131 133 131 136 119L146 44z" fill={c.glass} opacity={0.85} />
    <path d="M58 60L65.5 115C68 125 132 125 134.5 115L142 60z" fill={c.paperLight} />
    <path d="M58 60L60 74.5C76 85 124 85 140 74.5L142 60z" fill={c.raspberry} />
    <path d="M62.7 95L65.5 115C68 125 132 125 134.5 115L137.3 95C124 105 76 105 62.7 95z" fill={c.pink} />
    <path d="M126 47L120 126C129 125 135 122 136 119L146 44z" fill={c.shadow} opacity={0.08} />
    <ellipse cx={100} cy={60} rx={42} ry={11} fill={c.raspberryLight} />
    <ellipse cx={100} cy={61.5} rx={39} ry={9} fill={c.raspberry} />
    <path d="M54 44a46 12 0 0 1 92 0" stroke={c.white} strokeWidth={2.5} fill="none" opacity={0.75} />
    {leaf(119, 34, 1.15, -30)}
    {leaf(80, 36, 1, 208, c.leafLight)}
    {blueberry(80, 47, 1.25)}
    {raspberry(101, 34, 1.35, -6)}
    {blueberry(122, 46, 1.25, 40)}
    {raspberry(89, 50, 1.3, 10)}
    {raspberry(111, 51, 1.3, -10)}
    <path d="M54 44a46 12 0 0 0 92 0" stroke={c.white} strokeWidth={2.5} fill="none" />
    <path d="M64 62L71 114" stroke={c.white} strokeWidth={5} strokeLinecap="round" opacity={0.6} />
    <path d="M74 68L76 84" stroke={c.white} strokeWidth={2.5} strokeLinecap="round" opacity={0.5} />
  </>
);
