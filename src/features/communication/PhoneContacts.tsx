import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useServerFn } from '@tanstack/react-start';
import { Contact, Loader2, MessageCircle, Phone, RefreshCw, Search, Trash2, UserPlus, Video } from 'lucide-react';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';

import { ProfileAvatar } from '@/components/profile/ProfileAvatar';
import { Button } from '@/components/ui/button';
import { supabase } from '@/integrations/supabase/client';
import { buildPhoneBook, fromSavedContacts, matchesContactQuery, toSavedContacts } from '@/lib/communication-rules';
import { listPhoneContacts, markContactInvited, savePhoneContacts } from '@/lib/communication.functions';
import { nativeShell } from '@/lib/native-shell';
import { referralLink } from '@/lib/prefs';

type PickerNavigator = Navigator & { contacts?: { select: (props: string[], options: { multiple: boolean }) => Promise<{ name?: string[]; tel?: string[] }[]> } };
type RawContact = { name: string; numbers: string[] };
const INVITE_TEXT = 'Bonjour ! Rejoins-moi sur PANU pour discuter et partager des moments ensemble.';
const consentKey = (userId: string) => `panu-contacts-ok:${userId}`;

/**
 * The phone's address book as one list: contacts who have a PANU account can be called over the Internet
 * (audio or video) or messaged; the others can be invited. Imported contacts are saved in the member's own
 * account (owner-only rows), so the list is there after a restart or a new sign-in without importing again.
 */
export function PhoneContacts({ userId, busy, onAction }: { userId: string; busy: boolean; onAction: (profileId: string, action: 'audio' | 'video' | 'message') => void }) {
  const list = useServerFn(listPhoneContacts), save = useServerFn(savePhoneContacts), markInvited = useServerFn(markContactInvited);
  const qc = useQueryClient();
  const key = ['phone-contacts', userId];
  const [error, setError] = useState('');
  const [reading, setReading] = useState(false);
  const [query, setQuery] = useState('');
  const [inApp, setInApp] = useState(false);
  const [picker, setPicker] = useState(false);
  const saved = useQuery({ queryKey: key, queryFn: () => list(), staleTime: 60_000 });

  /** Reads the phone, then saves into the account. The Android app sees the whole address book, so it replaces the saved list; a browser picker only adds the chosen contacts. */
  async function read(silent = false) {
    if (!silent) setError('');
    setReading(true);
    try {
      const native = nativeShell();
      let raw: RawContact[]; let whole = false;
      if (native) {
        const r = await native.readContacts();
        if (r.permission !== 'granted') { if (!silent) setError('Accès au répertoire refusé. Autorisez les contacts pour PANU dans les réglages du téléphone.'); return; }
        localStorage.setItem(consentKey(userId), '1');
        raw = r.contacts; whole = true;
      } else {
        const nav = navigator as PickerNavigator;
        if (!nav.contacts) { setError('Ce navigateur ne donne pas accès au répertoire. Ouvrez PANU dans l’application Android pour importer vos contacts.'); return; }
        raw = (await nav.contacts.select(['name', 'tel'], { multiple: true })).map((c) => ({ name: c.name?.[0] ?? '', numbers: c.tel ?? [] }));
      }
      const contacts = toSavedContacts(raw);
      if (!contacts.length) return; // an empty read never wipes what is already saved
      await save({ data: { contacts, replace: whole } });
      await qc.invalidateQueries({ queryKey: key });
    } catch (e) {
      if (!silent && !(e instanceof Error && e.name === 'AbortError')) setError(e instanceof Error && /enregistr/.test(e.message) ? 'Vos contacts n’ont pas pu être enregistrés. Réessayez.' : 'Lecture du répertoire impossible. Réessayez.');
    } finally { setReading(false); }
  }

  // In the Android app, a member who already agreed gets the saved list refreshed from the phone in the background.
  useEffect(() => {
    const native = Boolean(nativeShell());
    setInApp(native);
    setPicker(Boolean((navigator as PickerNavigator).contacts));
    if (native && localStorage.getItem(consentKey(userId)) === '1') void read(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  async function clear() {
    if (!window.confirm('Effacer tous vos contacts enregistrés sur PANU ? Votre répertoire sur le téléphone n’est pas modifié.')) return;
    const { error: e } = await supabase.from('phone_contacts').delete().eq('user_id', userId);
    if (e) { toast.error('Effacement impossible. Réessayez.'); return; }
    localStorage.removeItem(consentKey(userId));
    await qc.invalidateQueries({ queryKey: key });
    toast.success('Contacts effacés de PANU.');
  }

  async function invite(number: string) {
    try {
      const r = await supabase.rpc('my_referral_code');
      if (r.error || !r.data) throw new Error('Lien d’invitation indisponible.');
      const url = referralLink('https://panu.site', r.data);
      if (navigator.share) await navigator.share({ title: 'PANU', text: INVITE_TEXT, url });
      else window.open(`https://wa.me/${number.replace('+', '')}?text=${encodeURIComponent(`${INVITE_TEXT}\n${url}`)}`, '_blank', 'noopener,noreferrer');
      await supabase.rpc('record_invite_share');
      await markInvited({ data: { phone: number } });
      await qc.invalidateQueries({ queryKey: key });
    } catch (e) {
      if (!(e instanceof Error && e.name === 'AbortError')) toast.error(e instanceof Error ? e.message : 'Invitation impossible.');
    }
  }

  if (saved.isPending) return <div className="flex justify-center py-6"><Loader2 className="size-5 animate-spin text-muted-foreground" /></div>;
  const rows = saved.data ?? [];
  if (!rows.length) {
    return (
      <section aria-labelledby="phone-contacts-title" className="space-y-3">
        <h2 id="phone-contacts-title" className="font-semibold">Contacts</h2>
        <p className="text-sm text-muted-foreground">
          PANU enregistre les noms et numéros de vos contacts dans votre compte pour les garder affichés et retrouver ceux déjà inscrits. Vous seul y avez accès et vous pouvez les effacer à tout moment. Les appels passent toujours par Internet.
        </p>
        <Button disabled={reading} onClick={() => void read()}>
          {reading ? <Loader2 className="animate-spin" /> : <Contact />} {inApp || !picker ? 'Importer mes contacts' : 'Choisir des contacts'}
        </Button>
        {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
        {saved.isError ? <p role="alert" className="text-sm text-destructive">Vos contacts enregistrés ne peuvent pas être affichés pour l’instant.</p> : null}
        <Button asChild variant="outline"><Link to="/amis">Mon numéro et confidentialité</Link></Button>
      </section>
    );
  }

  const { contacts, matches, invited } = fromSavedContacts(rows);
  const book = buildPhoneBook(contacts, matches);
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
        <Button size="icon" variant="ghost" aria-label="Actualiser les contacts" disabled={reading || saved.isFetching} onClick={() => void read()}>
          <RefreshCw className={reading || saved.isFetching ? 'animate-spin' : ''} />
        </Button>
      </div>
      <label className="relative block">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <input className="h-10 w-full rounded-full border border-border bg-surface pl-9 pr-3 text-sm" placeholder="Rechercher un nom ou un numéro" aria-label="Rechercher un contact" value={query} onChange={(e) => setQuery(e.target.value)} />
      </label>
      {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}

      <h3 className="pt-1 text-sm font-semibold text-muted-foreground">Contacts sur PANU</h3>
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
      {onPanu.length === 0 ? (
        <p className="text-sm text-muted-foreground">{query ? 'Aucun contact PANU ne correspond à cette recherche.' : 'Aucun de ces contacts n’a encore de compte PANU joignable par son numéro.'}</p>
      ) : null}

      <h3 className="pt-2 text-sm font-semibold text-muted-foreground">Inviter sur PANU</h3>
      <ul>
        {toInvite.map((c) => (
          <li key={c.number} className={row}>
            <span aria-hidden className="flex size-11 items-center justify-center rounded-full bg-muted text-sm font-semibold text-foreground">{(c.name.trim()[0] ?? '#').toUpperCase()}</span>
            <span className="min-w-0">
              <span className="block truncate text-sm font-semibold text-foreground">{c.name}</span>
              <span className="block truncate text-xs text-muted-foreground">{c.number}{invited.has(c.number) ? ` · Invité le ${new Date(invited.get(c.number)!).toLocaleDateString('fr-FR')}` : ''}</span>
            </span>
            <Button size="sm" variant="outline" className="shrink-0" aria-label={`Inviter ${c.name} sur PANU`} onClick={() => void invite(c.number)}><UserPlus /> {invited.has(c.number) ? 'Réinviter' : 'Inviter sur PANU'}</Button>
          </li>
        ))}
      </ul>
      {toInvite.length === 0 ? <p className="text-sm text-muted-foreground">{query ? 'Aucun contact à inviter ne correspond à cette recherche.' : 'Aucun contact à inviter.'}</p> : null}
      <p className="text-xs text-muted-foreground">Ces contacts sont enregistrés dans votre compte PANU ; vous seul y avez accès.</p>
      <div className="flex flex-wrap gap-2">
        <Button asChild variant="outline"><Link to="/amis">Mon numéro et confidentialité</Link></Button>
        <Button variant="outline" className="text-destructive" onClick={() => void clear()}><Trash2 /> Effacer mes contacts enregistrés</Button>
      </div>
    </section>
  );
}
