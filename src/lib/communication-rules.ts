import { parsePhoneNumberFromString, type CountryCode } from 'libphonenumber-js';
/** Tous les numéros valides d'un répertoire, sans doublon ; l'appelant les compare par lots de 1000. */
export function normalizeAllPhones(numbers: string[], country: CountryCode = 'CD') {
 return [...new Set(numbers.map(n => { const p = parsePhoneNumberFromString(n, country); return p?.isValid() ? p.number : null; }).filter((n): n is NonNullable<typeof n> => Boolean(n)))];
}
export function normalizePhones(numbers: string[], country: CountryCode = 'CD') {
 return normalizeAllPhones(numbers, country).slice(0,1000);
}
export function parseVcf(text: string) {
 const unfolded = text.replace(/\r?\n[ \t]/g,'');
 return unfolded.split(/BEGIN:VCARD/i).slice(1).map(block => ({name: block.match(/(?:^|\n)FN[^:]*:(.*)/i)?.[1]?.trim() ?? 'Contact', numbers: [...block.matchAll(/(?:^|\n)TEL[^:]*:(.*)/gi)].map(m => (m[1] ?? '').trim().replace(/^tel:/i,''))}));
}
export function callDuration(start: string | null, end: string | null, now: number) { return start ? Math.max(0,Math.floor(((end ? Date.parse(end) : now)-Date.parse(start))/1000)) : 0; }
/** Capture de la caméra pendant un appel vidéo, selon le réglage « Qualité des appels vidéo ». */
export function callCamera(quality: string) {
 const resolution = quality === 'saver' ? { width: 320, height: 180, frameRate: 15 } : quality === 'high' ? { width: 1280, height: 720, frameRate: 24 } : { width: 640, height: 360, frameRate: 24 };
 return { facingMode: 'user' as const, resolution };
}
/** Message montré quand un appel vient de se terminer, d'après son état réel enregistré ; null = rien à dire. */
export function callEndNotice(status: string, outgoing: boolean, name: string, seconds: number): string | null {
 if (status === 'declined') return outgoing ? `${name} a refusé l’appel.` : null;
 if (status === 'missed') return outgoing ? `${name} n’a pas répondu.` : `Appel manqué de ${name}.`;
 if (status === 'cancelled') return outgoing ? null : `Appel manqué de ${name}.`;
 if (status === 'ended') return `Appel terminé · ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
 return null;
}
export const activeCall = (status: string) => ['ringing','accepted','connected'].includes(status);
export function voiceValid(duration: number, size: number) { return duration > 0 && duration <= 300 && size > 0 && size <= 10*1024*1024; }
export function presenceLabel(online: boolean, lastSeen: string | null, now: number) {
 if (online) return 'En ligne';
 if (!lastSeen) return 'Hors ligne';
 const m = Math.max(0, Math.floor((now - Date.parse(lastSeen)) / 60000));
 if (m < 60) return `Vu il y a ${Math.max(1, m)} min`;
 const h = Math.floor(m / 60);
 return h < 24 ? `Vu il y a ${h} h` : `Vu il y a ${Math.floor(h / 24)} j`;
}

export type PhoneBookMatch = { number: string; id: string; username: string; display_name: string; avatar: string | null };
export type PhoneBookMember = { id: string; name: string; username: string; avatar: string | null };
export type PhoneBookInvite = { name: string; number: string };
/**
 * Répertoire du téléphone trié comme une liste de contacts : d'abord ceux qui ont un compte PANU joignable
 * (une seule ligne par compte, sous le nom du répertoire), puis ceux à inviter (une seule ligne par numéro).
 */
export function buildPhoneBook(contacts: { name: string; numbers: string[] }[], matches: PhoneBookMatch[], country: CountryCode = 'CD') {
 const byNumber = new Map(matches.map(m => [m.number as string, m]));
 const members = new Map<string, PhoneBookMember>(), invites = new Map<string, PhoneBookInvite>();
 for (const c of contacts) {
  const numbers = normalizeAllPhones(c.numbers, country) as string[];
  const first = numbers[0];
  if (!first) continue;
  const name = c.name.trim() || first;
  const hit = numbers.map(n => byNumber.get(n)).find(Boolean);
  if (hit) { if (!members.has(hit.id)) members.set(hit.id, { id: hit.id, name: c.name.trim() || hit.display_name, username: hit.username, avatar: hit.avatar }); }
  else if (!invites.has(first)) invites.set(first, { name, number: first });
 }
 const sort = <T extends { name: string }>(rows: T[]) => rows.sort((a, b) => a.name.localeCompare(b.name, 'fr', { sensitivity: 'base' }));
 const onPanu = sort([...members.values()]), toInvite = sort([...invites.values()]);
 return { onPanu, toInvite, total: onPanu.length + toInvite.length };
}
/** Recherche sans accents ni majuscules, sur le nom, l'identifiant ou le numéro. */
export function matchesContactQuery(query: string, ...fields: string[]) {
 const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
 const q = fold(query.trim());
 return !q || fields.some(f => fold(f).includes(q)) || (/\d/.test(q) && fields.some(f => f.replace(/\D/g, '').includes(q.replace(/\D/g, '') || '§')));
}

/** Contacts kept in the member's PANU account (table `phone_contacts`), so the list survives a restart or a new sign-in. */
export const SAVED_CONTACTS_MAX = 5000;
export type SavedContactInput = { phone: string; name: string; others: string[] };
/** One saved contact per first valid number; up to five other numbers are kept to recognise the same person. */
export function toSavedContacts(contacts: { name: string; numbers: string[] }[], country: CountryCode = 'CD'): SavedContactInput[] {
 const out = new Map<string, SavedContactInput>();
 for (const c of contacts) {
  const [phone, ...others] = normalizeAllPhones(c.numbers, country) as string[];
  if (phone && !out.has(phone)) out.set(phone, { phone, name: c.name.trim().slice(0, 120), others: others.slice(0, 5) });
 }
 return [...out.values()].slice(0, SAVED_CONTACTS_MAX);
}
export type SavedContactRow = { phone: string; other_numbers: string[]; name: string; invited_at: string | null; member: Omit<PhoneBookMatch, 'number'> | null };
/** Saved rows back into the shapes `buildPhoneBook` reads, plus the date each number was invited. */
export function fromSavedContacts(rows: SavedContactRow[]) {
 return {
  contacts: rows.map(r => ({ name: r.name, numbers: [r.phone, ...r.other_numbers] })),
  matches: rows.flatMap(r => r.member ? [{ ...r.member, number: r.phone }] : []),
  invited: new Map(rows.flatMap(r => r.invited_at ? [[r.phone, r.invited_at] as const] : [])),
 };
}
