import { describe,it,expect } from 'vitest';
import { normalizePhones,parseVcf,callDuration,activeCall,voiceValid,buildPhoneBook,matchesContactQuery,toSavedContacts,fromSavedContacts } from './communication-rules';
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
 it('sépare les contacts déjà sur PANU de ceux à inviter, sans doublon',()=>{
  const book=buildPhoneBook([{name:'Zoé',numbers:['0812345678']},{name:'Adel',numbers:['+243899999999','0812345678']},{name:'Bob',numbers:['+243811111111']},{name:'Bob bis',numbers:['0811111111']},{name:'Sans numéro',numbers:['abc']}],[{number:'+243812345678',id:'u1',username:'zoe',display_name:'Zoé K',avatar:null}]);
  expect(book.onPanu).toEqual([{id:'u1',name:'Zoé',username:'zoe',avatar:null}]);
  expect(book.toInvite).toEqual([{name:'Bob',number:'+243811111111'}]);
  expect(book.total).toBe(2);
 });
 it('recherche un contact sans tenir compte des accents ni des majuscules',()=>{
  expect(matchesContactQuery('zoe','Zoé Kabila')).toBe(true);
  expect(matchesContactQuery('8111','Bob','+243811111111')).toBe(true);
  expect(matchesContactQuery('xyz','Bob','+243811111111')).toBe(false);
  expect(matchesContactQuery('  ','Bob')).toBe(true);
 });
});
describe('Contacts enregistrés dans le compte',()=>{
 it('garde un contact par numéro principal, avec ses autres numéros',()=>expect(toSavedContacts([{name:' Zoé ',numbers:['0812345678','0991234567']},{name:'Doublon',numbers:['+243812345678']},{name:'Sans numéro',numbers:['abc']}])).toEqual([{phone:'+243812345678',name:'Zoé',others:['+243991234567']}]));
 it('retrouve les contacts PANU et les invitations déjà envoyées',()=>{
  const saved=fromSavedContacts([{phone:'+243812345678',other_numbers:[],name:'Zoé',invited_at:null,member:{id:'u1',username:'zoe',display_name:'Zoé K',avatar:null}},{phone:'+243991234567',other_numbers:[],name:'Abel',invited_at:'2026-12-11T10:00:00Z',member:null}]);
  const book=buildPhoneBook(saved.contacts,saved.matches);
  expect(book.onPanu.map(p=>p.id)).toEqual(['u1']);
  expect(book.toInvite).toEqual([{name:'Abel',number:'+243991234567'}]);
  expect(saved.invited.get('+243991234567')).toBe('2026-12-11T10:00:00Z');
 });
});

import { callCamera, callEndNotice } from './communication-rules';
describe('états de fin d’appel et qualité vidéo', () => {
  it('l’appelant est informé du refus et de l’absence de réponse', () => {
    expect(callEndNotice('declined', true, 'Awa', 0)).toBe('Awa a refusé l’appel.');
    expect(callEndNotice('missed', true, 'Awa', 0)).toBe('Awa n’a pas répondu.');
  });
  it('le destinataire voit un appel manqué, jamais son propre refus', () => {
    expect(callEndNotice('declined', false, 'Awa', 0)).toBeNull();
    expect(callEndNotice('missed', false, 'Awa', 0)).toBe('Appel manqué de Awa.');
    expect(callEndNotice('cancelled', false, 'Awa', 0)).toBe('Appel manqué de Awa.');
    expect(callEndNotice('cancelled', true, 'Awa', 0)).toBeNull();
  });
  it('un appel terminé affiche sa durée réelle', () => {
    expect(callEndNotice('ended', true, 'Awa', 133)).toBe('Appel terminé · 2:13');
  });
  it('la qualité choisie fixe la capture de la caméra', () => {
    expect(callCamera('saver').resolution.height).toBe(180);
    expect(callCamera('high').resolution.height).toBe(720);
    expect(callCamera('auto').resolution.height).toBe(360);
  });
});
