import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { Gift } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { getGiftCatalogue } from '@/lib/gifts.functions';
import { GiftGrid } from './GiftGrid';
import { GiftPreview } from './GiftScene';
import { GiftComposer } from './GiftComposer';

/** Soutien depuis une publication : même catalogue et même envoi serveur que les directs, cible « post ». */
export function PostGiftSheet({ postId, authorName, onClose }: { postId: string; authorName: string; onClose: () => void }) {
  const catalogue = useQuery({ queryKey: ['panu-gifts', 'catalogue'], queryFn: () => getGiftCatalogue() });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [sentId, setSentId] = useState<string | null>(null);
  const selected = catalogue.data?.find((g) => g.id === selectedId);
  const sent = catalogue.data?.find((g) => g.id === sentId);
  return <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
    <DialogContent className="max-h-[90dvh] max-w-sm overflow-y-auto">
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2"><Gift className="size-5 text-gold" />Envoyer un cadeau</DialogTitle>
        <DialogDescription>Soutenez {authorName} pour cette publication.</DialogDescription>
      </DialogHeader>
      {sent ? <div role="status" className="space-y-3 text-center">
        <GiftPreview gift={sent} />
        <p className="text-base font-semibold">{sent.name} envoyé à {authorName}</p>
        <p className="text-xs text-muted-foreground">L’envoi est enregistré dans votre historique.</p>
        <div className="grid grid-cols-2 gap-2">
          <Button variant="outline" onClick={() => setSentId(null)}>Envoyer un autre</Button>
          <Button onClick={onClose}>Fermer</Button>
        </div>
        <Button asChild variant="link" size="sm"><Link to="/cadeaux">Mes cadeaux</Link></Button>
      </div> : selected ? <div className="space-y-3">
        <Button variant="ghost" size="sm" onClick={() => setSelectedId(null)}>← Tous les cadeaux</Button>
        <div className="mx-auto w-44"><GiftPreview gift={selected} /></div>
        <h3 className="text-center font-semibold">{selected.name} · {BigInt(selected.price_coins).toLocaleString('fr-FR')} Coins</h3>
        <GiftComposer key={selected.id} giftId={selected.id} available={selected.available} target={{ kind: 'post', targetId: postId }} onSent={() => { setSentId(selected.id); setSelectedId(null); }} />
      </div> : <div>
        {catalogue.isPending ? <p className="text-sm text-muted-foreground">Chargement du catalogue…</p> : null}
        {catalogue.isError ? <p role="alert" className="text-sm text-destructive">{catalogue.error.message}</p> : null}
        {catalogue.data?.length ? <GiftGrid gifts={catalogue.data} onSelect={setSelectedId} /> : null}
        {catalogue.data?.length === 0 ? <p className="py-4 text-sm text-muted-foreground">Aucun cadeau disponible.</p> : null}
      </div>}
    </DialogContent>
  </Dialog>;
}
