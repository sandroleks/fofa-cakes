import { c } from '../palette';
import { ground } from '../parts';

/** Anything else: a plain kitchen jar with a wooden lid and an empty label. */
export default () => (
  <>
    {ground(30, 48, 85)}
    <path d="M25 26H71C77 29 79 33 79 39V77C79 84 75 87 69 87H27C21 87 17 84 17 77V39C17 33 19 29 25 26z" fill={c.glass} />
    <path d="M21 41C38 45 58 37 75 41V76C75 81 72 83.5 67 83.5H29C24 83.5 21 81 21 76z" fill={c.paperDark} />
    <path d="M21 41C38 45 58 37 75 41V47C58 43 38 51 21 47z" fill={c.paper} />
    <path d="M62 26H71C77 29 79 33 79 39V77C79 84 75 87 69 87H55C64 82 66 74 66 62V38C66 33 65 29 62 26z" fill={c.shadow} opacity={0.12} />
    <path d="M23.5 34C22.5 36 22 38 22 41V58" stroke={c.white} strokeWidth={4} strokeLinecap="round" fill="none" />
    <path d="M22 12Q22 8 26 8H70Q74 8 74 12V24Q74 28 70 28H26Q22 28 22 24z" fill={c.wood} />
    <path d="M60 8H70Q74 8 74 12V24Q74 28 70 28H60z" fill={c.woodDark} />
    <path d="M28 14H46M33 21H52" stroke={c.woodDark} strokeWidth={2} strokeLinecap="round" opacity={0.7} />
    <rect x={30} y={53} width={33} height={21} rx={4} fill={c.white} />
    <path d="M37 61H56M37 67H49" stroke={c.cardDark} strokeWidth={2.5} strokeLinecap="round" />
  </>
);
