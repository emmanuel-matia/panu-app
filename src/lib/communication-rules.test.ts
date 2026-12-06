import { describe,it,expect } from 'vitest';
import { normalizePhones,parseVcf,callDuration,activeCall,voiceValid } from './communication-rules';
describe('Communication réelle',()=>{
 it('normalise la RDC en +243 et déduplique',()=>expect(normalizePhones(['0812345678','+243812345678'])).toEqual(['+243812345678']));
 it('ignore les numéros invalides',()=>expect(normalizePhones(['abc','123'])).toEqual([]));
 it('importe uniquement les cartes choisies',()=>expect(parseVcf('BEGIN:VCARD\nFN:Emmanuel\nTEL:+243812345678\nEND:VCARD')).toEqual([{name:'Emmanuel',numbers:['+243812345678']}]));
 it('durée nulle avant connexion réelle',()=>expect(callDuration(null,null,10000)).toBe(0));
 it('durée arrêtée à la fin',()=>expect(callDuration('2026-12-06T06:00:00Z','2026-12-06T06:00:42Z',0)).toBe(42));
 it('un appel terminé ne sonne plus',()=>expect(activeCall('ended')).toBe(false));
 it('audio enregistré dans la limite autorisée',()=>{expect(voiceValid(12,2048)).toBe(true);expect(voiceValid(0,2048)).toBe(false);expect(voiceValid(301,2048)).toBe(false);});
});
import { presenceLabel } from './communication-rules';
describe('Statut de présence',()=>{
 const now=Date.parse('2026-12-06T12:00:00Z');
 it('en ligne prime',()=>expect(presenceLabel(true,null,now)).toBe('En ligne'));
 it('statut masqué = hors ligne',()=>expect(presenceLabel(false,null,now)).toBe('Hors ligne'));
 it('dernière connexion en minutes',()=>expect(presenceLabel(false,'2026-12-06T11:50:00Z',now)).toBe('Vu il y a 10 min'));
 it('dernière connexion en heures',()=>expect(presenceLabel(false,'2026-12-06T09:00:00Z',now)).toBe('Vu il y a 3 h'));
});
