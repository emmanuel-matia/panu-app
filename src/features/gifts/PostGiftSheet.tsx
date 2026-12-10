import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { Coins, Gift } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { getGiftCatalogue } from '@/lib/gifts.functions';
import { GiftArtwork } from './GiftArtwork';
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
        <div className="mx-auto w-40"><GiftArtwork name={sent.name} imageUrl={sent.imageUrl} animationUrl={sent.animationUrl} animation={sent.animation} animate large /></div>
        <p className="text-base font-semibold">{sent.name} envoyé à {authorName}</p>
        <p className="text-xs text-muted-foreground">L’envoi est enregistré dans votre historique.</p>
        <div className="grid grid-cols-2 gap-2">
          <Button variant="outline" onClick={() => setSentId(null)}>Envoyer un autre</Button>
          <Button onClick={onClose}>Fermer</Button>
        </div>
        <Button asChild variant="link" size="sm"><Link to="/cadeaux">Mes cadeaux</Link></Button>
      </div> : selected ? <div className="space-y-3">
        <Button variant="ghost" size="sm" onClick={() => setSelectedId(null)}>← Tous les cadeaux</Button>
        <div className="mx-auto w-28"><GiftArtwork name={selected.name} imageUrl={selected.imageUrl} animationUrl={selected.animationUrl} animation={selected.animation} animate /></div>
        <h3 className="text-center font-semibold">{selected.name} · {BigInt(selected.price_coins).toLocaleString('fr-FR')} Coins</h3>
        <GiftComposer key={selected.id} giftId={selected.id} available={selected.available} target={{ kind: 'post', targetId: postId }} onSent={() => { setSentId(selected.id); setSelectedId(null); }} />
      </div> : <div>
        {catalogue.isPending ? <p className="text-sm text-muted-foreground">Chargement du catalogue…</p> : null}
        {catalogue.isError ? <p role="alert" className="text-sm text-destructive">{catalogue.error.message}</p> : null}
        <div className="grid grid-cols-3 gap-2 p-1">{catalogue.data?.map((item) => <Button key={item.id} variant="outline" className="h-auto flex-col p-2" disabled={!item.available} aria-label={`${item.name}, ${item.price_coins} Coins`} onClick={() => setSelectedId(item.id)}>
          <GiftArtwork name={item.name} imageUrl={item.imageUrl} />
          <span className="text-xs font-semibold whitespace-normal">{item.name}</span>
          <span className="flex items-center gap-1 text-xs text-gold"><Coins className="size-3" />{BigInt(item.price_coins).toLocaleString('fr-FR')}</span>
        </Button>)}</div>
        {catalogue.data?.length === 0 ? <p className="py-4 text-sm text-muted-foreground">Aucun cadeau disponible.</p> : null}
      </div>}
    </DialogContent>
  </Dialog>;
}
