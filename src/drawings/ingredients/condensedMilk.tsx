import { c } from '../palette';
import { ground } from '../parts';

/** An open tin with thick milk running over its edge. */
export default () => (
  <>
    {ground(31, 48, 84)}
    <path d="M18 26V76C18 89 78 89 78 76V26z" fill={c.steel} />
    <path d="M18 34V69C18 82 78 82 78 69V34C78 46 18 46 18 34z" fill={c.sachet} />
    <path d="M18 34V41C18 53 78 53 78 41V34C78 46 18 46 18 34z" fill={c.tubStripe} />
    <path d="M62 24L62 84C72 82 78 80 78 76V26z" fill={c.shadow} opacity={0.13} />
    <ellipse cx={48} cy={63} rx={15.5} ry={13} fill={c.milk} />
    <path d="M48 54C52 59 54 61.5 54 65A6 6 0 0 1 42 65C42 61.5 44 59 48 54z" fill={c.blue} />
    <path d="M45 65a3 3 0 0 0 2 2.8" stroke={c.white} strokeWidth={1.6} strokeLinecap="round" fill="none" />
    <ellipse cx={48} cy={26} rx={31} ry={11} fill={c.steelDark} />
    <ellipse cx={48} cy={25} rx={31} ry={11} fill={c.steel} />
    <ellipse cx={48} cy={25.5} rx={27} ry={8.5} fill={c.cream} />
    <path d="M34 24C40 20 46 27 54 23.5 60 21 65 24 61 27 54 30 45 26 38 28.5 33 29.5 30 26.5 34 24z" fill={c.creamShade} />
    <path d="M22 28C20 34 21 41 21 47 21 54 29.5 54 29.5 47 29.5 43 34 43 34 47V56C34 63 42 63 42 56V35.5C34 35 25 32 22 28z" fill={c.cream} />
    <path d="M38 35.2V58C38 60 37.5 61 36.5 61 39.5 62 42 60 42 56V35.5z" fill={c.creamShade} />
  </>
);
