import { c } from '../palette';
import { ground } from '../parts';

/** A block of butter on its dish, with two slices cut off. */
export default () => (
  <>
    {ground(42, 50, 81)}
    <ellipse cx={48} cy={72} rx={43} ry={14} fill={c.blueLight} />
    <ellipse cx={48} cy={69} rx={43} ry={14} fill={c.white} />
    <ellipse cx={49} cy={69} rx={33} ry={9} fill={c.sugarShade} />
    <path d="M36 39L80 46V67L36 61z" fill={c.butter} />
    <path d="M36 39L24 47V69L36 61z" fill={c.butterDark} />
    <path d="M36 39L50 28 90 35 80 46z" fill={c.butterLight} />
    <path d="M80 46L90 35V57L80 67z" fill={c.butterDark} />
    <path d="M24 47L36 39 80 46 69 55z" fill={c.butterLight} />
    <path d="M24 47L69 55V76L24 68z" fill={c.butter} />
    <path d="M69 55L80 46V67L69 76z" fill={c.butterDark} />
    <path d="M12 60L20 52 29 54 29 73 20 79 12 77z" fill={c.butterDark} />
    <path d="M8 59L22 62V81L8 78z" fill={c.lemonSponge} />
    <path d="M8 59L15 53 29 56 22 62z" fill={c.butterPale} />
    <path d="M22 62L29 56V75L22 81z" fill={c.butterDark} />
    <path d="M32 54l18 3" stroke={c.butterPale} strokeWidth={3} strokeLinecap="round" />
  </>
);
