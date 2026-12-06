import { parsePhoneNumberFromString, type CountryCode } from 'libphonenumber-js';
export function normalizePhones(numbers: string[], country: CountryCode = 'CD') {
 return [...new Set(numbers.map(n => { const p = parsePhoneNumberFromString(n, country); return p?.isValid() ? p.number : null; }).filter((n): n is NonNullable<typeof n> => Boolean(n)))].slice(0,1000);
}
export function parseVcf(text: string) {
 const unfolded = text.replace(/\r?\n[ \t]/g,'');
 return unfolded.split(/BEGIN:VCARD/i).slice(1).map(block => ({name: block.match(/(?:^|\n)FN[^:]*:(.*)/i)?.[1]?.trim() ?? 'Contact', numbers: [...block.matchAll(/(?:^|\n)TEL[^:]*:(.*)/gi)].map(m => (m[1] ?? '').trim().replace(/^tel:/i,''))}));
}
export function callDuration(start: string | null, end: string | null, now: number) { return start ? Math.max(0,Math.floor(((end ? Date.parse(end) : now)-Date.parse(start))/1000)) : 0; }
export const activeCall = (status: string) => ['ringing','accepted','connected'].includes(status);
export function voiceValid(duration: number, size: number) { return duration > 0 && duration <= 300 && size > 0 && size <= 10*1024*1024; }
