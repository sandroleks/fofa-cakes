import { c } from '../palette';
import { ground } from '../parts';

/** A milk carton. */
export default () => (
  <>
    {ground(32, 52)}
    <path d="M22 37H58V84H25Q22 84 22 81z" fill={c.white} />
    <path d="M58 37L76 34V77L58 84z" fill={c.cardShade} />
    <path d="M22 37L29 20H64L58 37z" fill={c.card} />
    <path d="M58 37L64 20 76 34z" fill={c.cardDark} />
    <path d="M27 10H66V21H27z" fill={c.blue} />
    <path d="M60 10H66V21H60z" fill={c.blueDark} />
    <path d="M22 60C30 54 36 66 44 62S54 57 58 59V84H25Q22 84 22 81z" fill={c.blue} />
    <path d="M58 59C64 60 70 54 76 55V77L58 84z" fill={c.blueDark} />
    <path d="M40 40C45 46 47 49 47 52.5A7 7 0 0 1 33 52.5C33 49 35 46 40 40z" fill={c.blueLight} />
    <path d="M36.5 52.5a3.5 3.5 0 0 0 2.5 3.3" stroke={c.white} strokeWidth={1.8} strokeLinecap="round" fill="none" />
    <path d="M26 42V54" stroke={c.glass} strokeWidth={3} strokeLinecap="round" />
  </>
);
