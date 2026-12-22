import { c } from '../palette';
import { plate, round, shine, swirl } from '../parts';
import { drips } from '../shapes';

const { LEFT, RIGHT } = round;

/** Dark sponge, chocolate cream, a shiny glaze and swirls of milk chocolate. */
export default () => (
  <>
    {plate()}
    {round({
      y: 60,
      top: c.chocolate,
      sides: [[60, 114, c.mousseDark]],
      middle: [[60, 114, c.tiramisuTop], [60, 66, c.chocolate], [79, 84, c.mousseLight], [97, 102, c.mousseLight]],
      over: <path d={drips(60, [14, 25, 11], 6, 180, LEFT) + drips(60, [19, 12], 6, RIGHT, 0)} fill={c.chocolate} />,
    })}
    {shine(57, c.chocolateLight, 0.9)}
    {swirl(112, 51, 0.95, c.mousse, c.mousseDark)}
    {swirl(83, 51, 0.95, c.mousse, c.mousseDark)}
    {swirl(137, 57, 0.95, c.mousse, c.mousseDark)}
    {swirl(62, 61, 1, c.mousse, c.mousseDark)}
    {swirl(86, 68, 1.05, c.mousse, c.mousseDark)}
    <path d="M121 60l5 1M126 53l5 1M99 49l4 1M147 65l4-2M71 53l3-2M102 61l3 2M50 60l3-1" stroke={c.mousseLight} strokeWidth={2} strokeLinecap="round" />
  </>
);
