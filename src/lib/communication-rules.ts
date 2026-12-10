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
