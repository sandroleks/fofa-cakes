import type { ReactElement } from 'react';
import basque from './cakes/basque';
import berryCheesecake from './cakes/berryCheesecake';
import brownie from './cakes/brownie';
import cake from './cakes/cake';
import caramel from './cakes/caramel';
import carrot from './cakes/carrot';
import cheesecake from './cakes/cheesecake';
import chocolate from './cakes/chocolate';
import chocolateRaspberry from './cakes/chocolateRaspberry';
import coconut from './cakes/coconut';
import dessert from './cakes/dessert';
import fruitTart from './cakes/fruitTart';
import honey from './cakes/honey';
import lemon from './cakes/lemon';
import mousse from './cakes/mousse';
import napoleon from './cakes/napoleon';
import pavlova from './cakes/pavlova';
import pistachio from './cakes/pistachio';
import plainCheesecake from './cakes/plainCheesecake';
import redVelvet from './cakes/redVelvet';
import strawberry from './cakes/strawberry';
import tiramisu from './cakes/tiramisu';

/** Every cake drawing, 200 × 160. The last three stand for a type. */
export const CAKES = {
  basque, plainCheesecake, berryCheesecake, pistachio, lemon, chocolate, chocolateRaspberry, strawberry,
  carrot, honey, redVelvet, coconut, caramel, napoleon, tiramisu, fruitTart, brownie, pavlova, mousse,
  cheesecake, cake, dessert,
} satisfies Record<string, () => ReactElement>;

export type CakeDrawingName = keyof typeof CAKES;
