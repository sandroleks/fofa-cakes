import { c } from '../palette';
import { ground, put } from '../parts';

const SQUARES = [[-22, -36], [-7, -36], [8, -36], [-22, -20], [-7, -20], [8, -20], [-22, -4], [-7, -4], [8, -4]] as const;

/** A bar half out of its wrapper. */
export default () => (
  <>
    {ground(36, 50, 83)}
    {put(50, 48, 1, 16, (
      <>
        <path d="M-21-38H21Q25-38 25-34V20H-25V-34Q-25-38-21-38z" fill={c.chocolateDark} />
        {SQUARES.map(([x, y]) => (
          <g key={`${x} ${y}`}>
            <rect x={x} y={y} width={13.5} height={14} rx={2} fill={c.chocolateLight} />
            <path d={`M${x + 3} ${y + 3}h7.5v8h-7.5z`} fill={c.mousseDark} />
          </g>
        ))}
        <path d="M-27 3L-20-2-13 4-6-2 1 4 8-2 15 4 22-2 27 3V10H-27z" fill={c.steel} />
        <path d="M-27 8L-20 3-13 9-6 3 1 9 8 3 15 9 22 3 27 8V36Q27 39 24 39H-24Q-27 39-27 36z" fill={c.raspberry} />
        <path d="M14 8L15 9 22 3 27 8V36Q27 39 24 39H10z" fill={c.raspberryDark} opacity={0.6} />
        <path d="M-27 18H27V29H-27z" fill={c.honeyLight} />
        <path d="M12.5 18H27V29H11.5z" fill={c.honey} />
      </>
    ))}
  </>
);
