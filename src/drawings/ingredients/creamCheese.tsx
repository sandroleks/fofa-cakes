import { c } from '../palette';
import { ground } from '../parts';

/** A white block, half out of its blue wrapper, with a slice cut off. */
export default () => (
  <>
    {ground(43, 50, 82)}
    <path d="M14 50L54 64V86L14 71z" fill={c.white} />
    <path d="M14 50L50 35 90 47 54 64z" fill={c.milk} />
    <path d="M54 64L90 47V68L54 86z" fill={c.sugarDark} />
    <path d="M36 58L42 55 40 51 46 48 44 44 51 41 50 35 90 47 54 64z" fill={c.blueLight} />
    <path d="M36 57.7L54 64V86L36 79 39 74 35 70 39 65z" fill={c.blue} />
    <path d="M54 64L90 47V68L54 86z" fill={c.blueDark} />
    <path d="M62 60.2L69 57V78.5L62 82zM76 53.6L82 50.8V72L76 75z" fill={c.white} opacity={0.55} />
    <path d="M36 58L42 55 40 51 46 48 44 44 51 41 50 35" stroke={c.steel} strokeWidth={3} strokeLinejoin="round" fill="none" />
    <path d="M36 57.7L39 65 35 70 39 74 36 79" stroke={c.steel} strokeWidth={3} strokeLinejoin="round" fill="none" />
    <path d="M5 62L17 66V87L5 83z" fill={c.white} />
    <path d="M5 62L12 58.5 24 62.5 17 66z" fill={c.milk} />
    <path d="M17 66L24 62.5V83.5L17 87z" fill={c.sugarDark} />
  </>
);
