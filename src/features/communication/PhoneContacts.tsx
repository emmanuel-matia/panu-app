import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useServerFn } from '@tanstack/react-start';
import { Contact, Loader2, MessageCircle, Phone, RefreshCw, Search, UserPlus, Video } from 'lucide-react';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';

import { ProfileAvatar } from '@/components/profile/ProfileAvatar';
import { Button } from '@/components/ui/button';
import { supabase } from '@/integrations/supabase/client';
import { buildPhoneBook, matchesContactQuery, normalizeAllPhones } from '@/lib/communication-rules';
import { matchSelectedContacts } from '@/lib/communication.functions';
import { nativeShell } from '@/lib/native-shell';
import { referralLink } from '@/lib/prefs';

type PickerNavigator = Navigator & { contacts?: { select: (props: string[], options: { multiple: boolean }) => Promise<{ name?: string[]; tel?: string[] }[]> } };
type RawContact = { name: string; numbers: string[] };
const INVITE_TEXT = 'Bonjour ! Rejoins-moi sur PANU pour discuter et partager des moments ensemble.';
const consentKey = (userId: string) => `panu-contacts-ok:${userId}`;

/**
 * The phone's address book as one list: contacts who have a PANU account can be called over the Internet
 * (audio or video) or messaged; the others can be invited. The address book is compared, never stored.
 */
export function PhoneContacts({ userId, busy, onAction }: { userId: string; busy: boolean; onAction: (profileId: string, action: 'audio' | 'video' | 'message') => void }) {
  const match = useServerFn(matchSelectedContacts);
  const [raw, setRaw] = useState<RawContact[] | null>(null);
  const [error, setError] = useState('');
  const [reading, setReading] = useState(false);
  const [query, setQuery] = useState('');
  const [inApp, setInApp] = useState(false);
  const [picker, setPicker] = useState(false);

  async function read() {
    setError(''); setReading(true);
    try {
      const native = nativeShell();
      if (native) {
        const r = await native.readContacts();
        if (r.permission !== 'granted') { setError('Accès au répertoire refusé. Autorisez les contacts pour PANU dans les réglages du téléphone.'); return; }
        localStorage.setItem(consentKey(userId), '1');
        setRaw(r.contacts);
        return;
      }
      const nav = navigator as PickerNavigator;
      if (!nav.contacts) { setError('Ce navigateur ne donne pas accès au répertoire. Ouvrez PANU dans l’application Android pour voir vos contacts.'); return; }
      const rows = await nav.contacts.select(['name', 'tel'], { multiple: true });
      setRaw(rows.map((c) => ({ name: c.name?.[0] ?? '', numbers: c.tel ?? [] })));
    } catch (e) {
      if (!(e instanceof Error && e.name === 'AbortError')) setError('Lecture du répertoire impossible. Réessayez.');
    } finally { setReading(false); }
  }

  // In the Android app, a member who already agreed sees the list at once.
  useEffect(() => {
    const native = Boolean(nativeShell());
    setInApp(native);
    setPicker(Boolean((navigator as PickerNavigator).contacts));
    if (native && localStorage.getItem(consentKey(userId)) === '1') void read();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  const matches = useQuery({
    queryKey: ['phone-contacts', userId, raw?.length ?? 0, raw?.[0]?.name ?? ''],
    enabled: raw !== null,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const numbers = normalizeAllPhones((raw ?? []).flatMap((c) => c.numbers));
      const found = new Map<string, Awaited<ReturnType<typeof matchSelectedContacts>>[number]>();
      for (let i = 0; i < numbers.length; i += 1000) for (const row of await match({ data: { numbers: numbers.slice(i, i + 1000) } })) found.set(row.number, row);
      return [...found.values()];
    },
  });

  async function invite(number: string) {
    try {
      const r = await supabase.rpc('my_referral_code');
      if (r.error || !r.data) throw new Error('Lien d’invitation indisponible.');
      const url = referralLink('https://panu.site', r.data);
      if (navigator.share) await navigator.share({ title: 'PANU', text: INVITE_TEXT, url });
      else window.open(`https://wa.me/${number.replace('+', '')}?text=${encodeURIComponent(`${INVITE_TEXT}\n${url}`)}`, '_blank', 'noopener,noreferrer');
      await supabase.rpc('record_invite_share');
    } catch (e) {
      if (!(e instanceof Error && e.name === 'AbortError')) toast.error(e instanceof Error ? e.message : 'Invitation impossible.');
    }
  }

  if (raw === null) {
    return (
      <section aria-labelledby="phone-contacts-title" className="space-y-3">
        <h2 id="phone-contacts-title" className="font-semibold">Contacts</h2>
        <p className="text-sm text-muted-foreground">
          PANU compare les numéros de votre répertoire pour retrouver vos contacts déjà inscrits, sans conserver votre répertoire. Les appels passent toujours par Internet.
        </p>
        <Button disabled={reading} onClick={() => void read()}>
          {reading ? <Loader2 className="animate-spin" /> : <Contact />} {inApp || !picker ? 'Afficher mes contacts' : 'Choisir des contacts'}
        </Button>
        {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
        <Button asChild variant="outline"><Link to="/amis">Mon numéro et confidentialité</Link></Button>
      </section>
    );
  }

  const book = buildPhoneBook(raw, matches.data ?? []);
  const onPanu = book.onPanu.filter((p) => matchesContactQuery(query, p.name, p.username));
  const toInvite = book.toInvite.filter((c) => matchesContactQuery(query, c.name, c.number));
  const row = 'grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 py-2.5';

  return (
    <section aria-labelledby="phone-contacts-title" className="space-y-3">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
        <div className="min-w-0">
          <h2 id="phone-contacts-title" className="truncate font-semibold">Sélectionner un contact</h2>
          <p className="text-sm text-muted-foreground">{book.total} contact{book.total > 1 ? 's' : ''}</p>
        </div>
        <Button size="icon" variant="ghost" aria-label="Actualiser les contacts" disabled={reading || matches.isFetching} onClick={() => void read()}>
          <RefreshCw className={reading || matches.isFetching ? 'animate-spin' : ''} />
        </Button>
      </div>
      <label className="relative block">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <input className="h-10 w-full rounded-full border border-border bg-surface pl-9 pr-3 text-sm" placeholder="Rechercher un nom ou un numéro" aria-label="Rechercher un contact" value={query} onChange={(e) => setQuery(e.target.value)} />
      </label>
      {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
      {matches.isError ? <p role="alert" className="text-sm text-destructive">Vos contacts PANU ne peuvent pas être retrouvés pour l’instant. Les invitations restent possibles.</p> : null}

      <h3 className="pt-1 text-sm font-semibold text-muted-foreground">Contacts sur PANU</h3>
      {matches.isPending ? <div className="flex justify-center py-4"><Loader2 className="size-5 animate-spin text-muted-foreground" /></div> : null}
      <ul>
        {onPanu.map((p) => (
          <li key={p.id} className={row}>
            <ProfileAvatar url={p.avatar} alt="" size="md" />
            <Link to="/@{$username}" params={{ username: p.username }} className="min-w-0">
              <span className="block truncate text-sm font-semibold text-foreground">{p.name}</span>
              <span className="block truncate text-xs text-muted-foreground">Sur PANU · @{p.username}</span>
            </Link>
            <span className="flex shrink-0 gap-1">
              <Button size="icon" variant="ghost" disabled={busy} aria-label={`Appel audio à ${p.name}`} onClick={() => onAction(p.id, 'audio')}><Phone /></Button>
              <Button size="icon" variant="ghost" disabled={busy} aria-label={`Appel vidéo à ${p.name}`} onClick={() => onAction(p.id, 'video')}><Video /></Button>
              <Button size="icon" variant="ghost" disabled={busy} aria-label={`Message à ${p.name}`} onClick={() => onAction(p.id, 'message')}><MessageCircle /></Button>
            </span>
          </li>
        ))}
      </ul>
      {!matches.isPending && onPanu.length === 0 ? (
        <p className="text-sm text-muted-foreground">{query ? 'Aucun contact PANU ne correspond à cette recherche.' : 'Aucun de ces contacts n’a encore de compte PANU joignable par son numéro.'}</p>
      ) : null}

      <h3 className="pt-2 text-sm font-semibold text-muted-foreground">Inviter sur PANU</h3>
      <ul>
        {toInvite.map((c) => (
          <li key={c.number} className={row}>
            <span aria-hidden className="flex size-11 items-center justify-center rounded-full bg-muted text-sm font-semibold text-foreground">{(c.name.trim()[0] ?? '#').toUpperCase()}</span>
            <span className="min-w-0">
              <span className="block truncate text-sm font-semibold text-foreground">{c.name}</span>
              <span className="block truncate text-xs text-muted-foreground">{c.number}</span>
            </span>
            <Button size="sm" variant="outline" className="shrink-0" aria-label={`Inviter ${c.name} sur PANU`} onClick={() => void invite(c.number)}><UserPlus /> Inviter</Button>
          </li>
        ))}
      </ul>
      {toInvite.length === 0 ? <p className="text-sm text-muted-foreground">{query ? 'Aucun contact à inviter ne correspond à cette recherche.' : 'Aucun contact à inviter.'}</p> : null}
      <Button asChild variant="outline"><Link to="/amis">Mon numéro et confidentialité</Link></Button>
    </section>
  );
}
