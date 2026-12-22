import { c } from '../palette';
import { ground, strawberry } from '../parts';

/** A jar of jam with a cloth lid, and a strawberry beside it. */
export default () => (
  <>
    {ground(37, 50, 85)}
    <path d="M18 32H68C73 37 75 42 75 48V74C75 83 70 87 62 87H24C16 87 11 83 11 74V48C11 42 13 37 18 32z" fill={c.card} />
    <path d="M14 46C26 50 60 50 72 46V73C72 81 68 84 61 84H25C18 84 14 81 14 73z" fill={c.raspberry} />
    <path d="M59 48C64 47.6 69 47 72 46V73C72 81 68 84 61 84H48C58 80 60 72 60 62z" fill={c.raspberryDark} />
    <path d="M19 53V70" stroke={c.raspberryLight} strokeWidth={4.5} strokeLinecap="round" />
    <path d="M30 78l2-1M52 55l2 1M29 54l1.5 1M56 75l1 1.5M42 80l2 0" stroke={c.butterPale} strokeWidth={2} strokeLinecap="round" />
    <path d="M8 34C12 30 14 26 15 20 17 8 69 8 71 20 72 26 74 30 78 34 74 40 70 35 65 39 60 34 55 41 49 37 44 42 40 38 35 38 30 41 25 35 20 39 16 36 11 40 8 34z" fill={c.butter} />
    <path d="M57 11.5C65 13 70.5 16 71 20 72 26 74 30 78 34 74 40 70 35 65 39 62 36 59 37.5 56 38.5 61 30 61 20 57 11.5z" fill={c.butterDark} opacity={0.8} />
    <path d="M14 26C30 32 56 32 72 26" stroke={c.white} strokeWidth={3.5} fill="none" strokeLinecap="round" />
    <path d="M24 16l3-1.5M36 13l3-.5M31 21l3-.5M44 19l3 0M53 14.5l3 .5M57 21l3-.5" stroke={c.white} strokeWidth={3} strokeLinecap="round" />
    <rect x={25} y={55} width={28} height={20} rx={4.5} fill={c.white} />
    <path d="M31 62H47M34 68H44" stroke={c.pink} strokeWidth={2.5} strokeLinecap="round" />
    {strawberry(75, 69, 1.7, 12)}
  </>
);
