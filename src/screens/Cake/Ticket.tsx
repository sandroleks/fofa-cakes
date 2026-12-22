// "Ticket" at the bottom of a cake's page: the slip she sends to a customer. It says what the
// cake is and what it costs to buy, and nothing about what it costs her.
import { ReceiptText } from 'lucide-react';
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { drawTicket, fileName, type TicketContent } from '../../artwork/ticket';
import { useWorkspace } from '../../data/store';
import { eur, numberText } from '../../domain/format';
import type { Cake } from '../../domain/types';
import { Button } from '../../ui/Button';
import { PictureSheet } from '../../ui/PictureSheet';
import { useToast } from '../../ui/Toast';
import { dayText } from '../Menu/day';

export function TicketButton({ cake }: { cake: Cake }) {
  const { costOf } = useWorkspace();
  const toast = useToast();
  /** As the cake was when she asked for it. */
  const [ticket, setTicket] = useState<TicketContent | null>(null);
  const { problems, price } = costOf(cake);

  const make = () => {
    if (problems.length > 0) {
      toast({ text: 'Finish the recipe first.' });
      return;
    }
    setTicket({
      name: cake.name, tin: cake.tinCm === null ? null : `${numberText(cake.tinCm)} cm tin`,
      weight: cake.weightLabel, description: cake.description, date: dayText(), price: eur(price),
    });
  };
  return (
    <>
      <Button kind="outline" icon={ReceiptText} full onClick={make}>Ticket</Button>
      {/* Outside the bar of buttons, which gives a shape to everything in it. */}
      {createPortal(
        <PictureSheet
          title="Ticket" low open={ticket !== null} onClose={() => setTicket(null)}
          draw={async () => [await drawTicket(ticket!)]}
          name={() => fileName('ticket', ticket!.name)}
          describe={() => `Ticket for ${ticket!.name}, ${ticket!.price}`}
        />,
        document.body,
      )}
    </>
  );
}
