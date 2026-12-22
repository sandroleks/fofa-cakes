import { c } from '../palette';
import { ground } from '../parts';

/** A roll of baking paper with its end lying open. */
export default () => (
  <>
    {ground(41, 48, 84)}
    <path d="M14 36L62 18 88 60C90 66 86 70 80 72L40 86C36 87 33 85 31 81z" fill={c.paperLight} />
    <path d="M80 72L40 86C36 87 33 85 31 81L28 74 86 57 88 60C90 66 86 70 80 72z" fill={c.paper} />
    <path d="M40 86C45 84 46 79 43 75 58 71 74 66 86 60 90 66 86 70 80 72z" fill={c.creamShade} />
    <path d="M27 58L70 43M32 68L76 52" stroke={c.white} strokeWidth={2.5} strokeLinecap="round" opacity={0.8} />
    <path d="M10 24L58 7C66 5 74 12 74 21 74 28 71 32 66 34L20 51z" fill={c.crust} />
    <path d="M73.5 17C75 26 71 32 66 34L20 51 17 44 62 28C69 26 73 22 73.5 17z" fill={c.toast} />
    <path d="M18 27L56 13.5" stroke={c.crustLight} strokeWidth={4} strokeLinecap="round" />
    <ellipse cx={16} cy={37.5} rx={11} ry={14.5} transform="rotate(-18 16 37.5)" fill={c.crustLight} />
    <ellipse cx={16} cy={37.5} rx={6.5} ry={9} transform="rotate(-18 16 37.5)" fill={c.toastDark} />
    <ellipse cx={17.2} cy={38} rx={4.5} ry={7} transform="rotate(-18 17.2 38)" fill={c.coffeeDark} />
  </>
);
