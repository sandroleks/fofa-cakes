import type { ReactElement } from 'react';
import apple from './cakes/apple';
import basque from './cakes/basque';
import berryCheesecake from './cakes/berryCheesecake';
import biscuitCake from './cakes/biscuitCake';
import brownie from './cakes/brownie';
import cake from './cakes/cake';
import caramel from './cakes/caramel';
import carrot from './cakes/carrot';
import cheesecake from './cakes/cheesecake';
import chocolate from './cakes/chocolate';
import chocolateRaspberry from './cakes/chocolateRaspberry';
import coconut from './cakes/coconut';
import custardTart from './cakes/custardTart';
import dessert from './cakes/dessert';
import fruitTart from './cakes/fruitTart';
import honey from './cakes/honey';
import lemon from './cakes/lemon';
import napoleon from './cakes/napoleon';
import nut from './cakes/nut';
import orange from './cakes/orange';
import pavlova from './cakes/pavlova';
import pistachio from './cakes/pistachio';
import plainCheesecake from './cakes/plainCheesecake';
import pudim from './cakes/pudim';
import raspberryCake from './cakes/raspberryCake';
import redVelvet from './cakes/redVelvet';
import roll from './cakes/roll';
import strawberry from './cakes/strawberry';
import tiramisu from './cakes/tiramisu';
import * as cheesecakes from './cakes/cheesecakes';
import * as glasses from './cakes/glasses';

/** Every cake drawing, 200 × 160. The last three stand for a type. */
export const CAKES = {
  basque, plainCheesecake, berryCheesecake, pistachio, ...cheesecakes,
  lemon, orange, chocolate, chocolateRaspberry, strawberry, raspberryCake, apple, carrot, honey, redVelvet, coconut,
  caramel, nut, biscuitCake, napoleon, roll, tiramisu, fruitTart, custardTart, pudim, brownie, pavlova, ...glasses,
  cheesecake, cake, dessert,
} satisfies Record<string, () => ReactElement>;

export type CakeDrawingName = keyof typeof CAKES;
