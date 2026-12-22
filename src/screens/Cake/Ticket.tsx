// "Ticket" at the bottom of a cake's page: the slip she sends to a customer. It says what the
// cake is and what it costs to buy, and nothing about what it costs her.
import { ReceiptText } from 'lucide-react';
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { useLocation } from 'wouter';
import { drawTicket, fileName, type TicketContent } from '../../artwork/ticket';
import { useWorkspace } from '../../data/store';
import { eur, numberText } from '../../domain/format';
import type { Cake } from '../../domain/types';
import { Button } from '../../ui/Button';
import { PictureSheet } from '../../ui/PictureSheet';
import { useToast } from '../../ui/Toast';
import { dayText } from '../Menu/day';

/** `stop`: something on the page has to be put right first. It then shows her what, and says true. */
export function TicketButton({ cake, stop }: { cake: Cake; stop?: () => boolean }) {
  const { costOf } = useWorkspace();
  const toast = useToast();
  const [, navigate] = useLocation();
  /** The day she asked for it, while it is open. */
  const [day, setDay] = useState<string | null>(null);
  const { problems, price } = costOf(cake);

  // Nothing is sold for 0,00 €.
  const possible = problems.length === 0 && price > 0;
  if (day !== null && !possible) setDay(null);
  /** As the cake is now, also when that changes while she looks at it. */
  const ticket: TicketContent = {
    name: cake.name, tin: cake.tinCm === null ? null : `${numberText(cake.tinCm)} cm tin`,
    weight: cake.weightLabel, description: cake.description, date: day ?? '', price: eur(price),
  };

  const make = () => {
    if (stop?.()) return;
    if (possible) setDay(dayText());
    else {
      toast({
        text: 'Finish the recipe first.', ahead: true,
        next: { text: 'Edit recipe', on: '', run: () => navigate(`/cakes/${cake.id}/edit`) },
      });
    }
  };
  return (
    <>
      <Button kind="outline" icon={ReceiptText} full onClick={make}>Ticket</Button>
      {/* Outside the bar of buttons, which gives a shape to everything in it. */}
      {createPortal(
        <PictureSheet
          title="Ticket" low open={day !== null} onClose={() => setDay(null)} of={JSON.stringify(ticket)}
          draw={async () => [await drawTicket(ticket)]}
          name={() => fileName('ticket', ticket.name)}
          describe={() => `Ticket for ${ticket.name}, ${ticket.price}`}
        />,
        document.body,
      )}
    </>
  );
}
