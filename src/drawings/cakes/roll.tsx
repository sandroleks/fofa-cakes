import { c } from '../palette';
import { plate } from '../parts';
import { dots } from '../shapes';

const SPIRAL = 'M66 95C62 95 60 90 64 87 70 83 78 88 77 96 76 106 63 110 55 103 46 94 50 78 63 75 78 72 89 84 87 99';

/** A sponge roll with cream inside and sugar on top. */
export default () => (
  <>
    {plate(74, 0)}
    <path d="M62 60L140 45C160 43 172 60 171 78 170 94 161 104 150 106L74 127z" fill={c.sponge} />
    <path d="M171 70C172 90 162 103 150 106L74 127C82 124 90 118 94 106L160 92C166 88 170 80 171 70z" fill={c.shade} opacity={0.2} />
    <path d="M62 60L140 45C147 44.3 153 46 158 49.5L84 66C78 62 70 59.5 62 60z" fill={c.crustLight} />
    <path d="M100 75l9-2M124 63l10-2M142 76l9-2M112 92l10-2.5M150 58l6-1M96 102l7-2M132 90l8-2" stroke={c.spongeDark} strokeWidth={2.2} strokeLinecap="round" />
    <path d={dots([[92, 58, 1.5], [104, 60, 1.3], [115, 53, 1.6], [126, 55, 1.3], [138, 50, 1.6], [146, 53, 1.3], [84, 61, 1.3], [108, 55, 1.2], [120, 58, 1.2], [132, 52, 1.2], [98, 63, 1.2], [150, 49, 1.2], [130, 59, 1.3], [112, 64, 1.2]])} fill={c.white} />
    <ellipse cx={67} cy={94} rx={29} ry={34} transform="rotate(-4 67 94)" fill={c.toast} />
    <ellipse cx={66.5} cy={94} rx={26.5} ry={31.5} transform="rotate(-4 67 94)" fill={c.sponge} />
    <path d={SPIRAL} stroke={c.white} strokeWidth={6.5} strokeLinecap="round" fill="none" />
    <path d={SPIRAL} stroke={c.creamShade} strokeWidth={1.5} strokeLinecap="round" fill="none" transform="translate(1.5 2.2)" />
    <path d="M44 84C46 74 52 67 59 65" stroke={c.crustLight} strokeWidth={2.5} strokeLinecap="round" fill="none" />
    <path d="M100 129l3-1M112 126l2 0M150 119l3-1M38 122l2 1" stroke={c.spongeDark} strokeWidth={2.8} strokeLinecap="round" />
  </>
);
