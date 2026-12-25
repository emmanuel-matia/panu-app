import { describe, expect, it } from 'vitest';
import { messagingSenderId, stalePushToken, callPushData, safePushPath, pushTitle } from './push-rules';

describe('FCM call rules', () => {
  it('opens only allowed PANU destinations', () => {
    expect(safePushPath('https://other.example/steal')).toBe('/notifications');
    expect(safePushPath('//other.example')).toBe('/notifications');
    expect(safePushPath('/communication')).toBe('/communication');
    expect(safePushPath('/messages?conversation=00000000-0000-0000-0000-000000000001')).toBe('/messages?conversation=00000000-0000-0000-0000-000000000001');
    expect(safePushPath('/p/00000000-0000-0000-0000-000000000001')).toBe('/p/00000000-0000-0000-0000-000000000001');
  });
  it('keeps missed calls distinct from incoming calls', () => {
    expect(pushTitle('missed-call')).not.toBe(pushTitle('incoming-call'));
  });
  it('derives sender from the configured web app ID', () => {
    expect(messagingSenderId('1:123456:web:abc')).toBe('123456');
    expect(messagingSenderId(undefined)).toBe('');
    expect(messagingSenderId('invalid')).toBe('');
  });
  it('expires calls after the existing 45-second ringing window', () => {
    expect(callPushData('id', 'audio', '2026-12-06T19:35:00Z').expiresAt).toBe(String(Date.parse('2026-12-06T19:35:45Z')));
  });
  it('removes only explicitly unregistered tokens, not malformed payloads or temporary failures', () => {
    expect(stalePushToken(404, JSON.stringify({ error: { details: [{ errorCode: 'UNREGISTERED' }] } }))).toBe(true);
    expect(stalePushToken(400, JSON.stringify({ error: { status: 'INVALID_ARGUMENT' } }))).toBe(false);
    expect(stalePushToken(503, 'unavailable')).toBe(false);
  });
});
import { pushBody, messagePreview, callPushAllowed } from './push-rules';
import { acceptHash } from './native-shell';
import { normalizeAllPhones } from './communication-rules';

describe('notifications de communication', () => {
  it('n’affiche l’aperçu du message que si le destinataire l’autorise', () => {
    const m = { body: 'Bonjour Emmanuel', voice_path: null, post_id: null };
    expect(messagePreview(m, true)).toBe('Bonjour Emmanuel');
    expect(messagePreview(m, false)).toBeNull();
    expect(pushBody('message', '', messagePreview(m, false))).toBe('Nouveau message');
    expect(messagePreview({ body: null, voice_path: 'u/voice-1.webm', post_id: null }, true)).toBe('🎤 Message vocal');
  });
  it('distingue appel audio, vidéo et manqué', () => {
    expect(pushBody('incoming-call', 'video', null)).toBe('Appel vidéo entrant');
    expect(pushBody('incoming-call', 'audio', null)).toBe('Appel audio entrant');
    expect(pushBody('missed-call', 'audio', null)).toBe('Appel audio manqué');
  });
  it('n’envoie une alerte d’appel que pour l’état correspondant (pas d’appel fantôme)', () => {
    expect(callPushAllowed('incoming-call', 'ringing')).toBe(true);
    expect(callPushAllowed('incoming-call', 'declined')).toBe(false);
    expect(callPushAllowed('missed-call', 'missed')).toBe(true);
    expect(callPushAllowed('missed-call', 'ended')).toBe(false);
    expect(callPushAllowed('call-ended', 'accepted')).toBe(true);
    expect(callPushAllowed('call-ended', 'ringing')).toBe(false);
  });
  it('ne décroche depuis une notification qu’avec un identifiant d’appel valide', () => {
    expect(acceptHash('#decrocher=00000000-0000-0000-0000-000000000001')).toBe('00000000-0000-0000-0000-000000000001');
    expect(acceptHash('#decrocher=../../x')).toBeNull();
    expect(acceptHash('')).toBeNull();
  });
  it('normalise tout un répertoire sans doublon (RDC par défaut)', () => {
    expect(normalizeAllPhones(['0812345678', '+243 812 345 678', 'abc'])).toEqual(['+243812345678']);
  });
});

import { pushPrompt } from './push-rules';
describe('demande de sonnerie', () => {
  const base = { native: true, asked: true, optedOut: false, snoozed: false, fullScreen: true } as const;
  it("laisse d'abord passer la demande du système dans l'application, puis rappelle après un refus", () => {
    expect(pushPrompt({ ...base, state: 'default', asked: false })).toBe('');
    expect(pushPrompt({ ...base, state: 'default' })).toBe('push');
    expect(pushPrompt({ ...base, state: 'denied' })).toBe('push');
    expect(pushPrompt({ ...base, state: 'denied', asked: false })).toBe('push');
  });
  it("demande l'affichage plein écran seulement quand Android le refuse", () => {
    expect(pushPrompt({ ...base, state: 'granted', fullScreen: false })).toBe('screen');
    expect(pushPrompt({ ...base, state: 'granted' })).toBe('');
    expect(pushPrompt({ ...base, state: 'granted', fullScreen: undefined })).toBe('');
    expect(pushPrompt({ ...base, state: 'granted', native: false, fullScreen: false })).toBe('');
  });
  it('respecte la désactivation choisie, « Plus tard » et un refus dans le navigateur', () => {
    expect(pushPrompt({ ...base, state: 'denied', optedOut: true })).toBe('');
    expect(pushPrompt({ ...base, state: 'default', snoozed: true })).toBe('');
    expect(pushPrompt({ ...base, state: 'granted', fullScreen: false, snoozed: true })).toBe('');
    expect(pushPrompt({ ...base, state: 'denied', native: false })).toBe('');
    expect(pushPrompt({ ...base, state: 'default', native: false, asked: false })).toBe('push');
  });
});

import { PUSH_DEVICE_MAX_AGE_MS } from './push-rules';
describe('téléphone inscrit mais PANU non ouvert', () => {
  it('continue de sonner bien au-delà de 30 jours, jusqu’à la limite de Firebase', () => {
    expect(PUSH_DEVICE_MAX_AGE_MS).toBe(270 * 24 * 60 * 60 * 1000);
  });
});

describe('restriction de batterie Android', () => {
  const granted = { state: 'granted' as const, native: true, asked: true, optedOut: false, snoozed: false, fullScreen: true };
  it('demande de lever la restriction seulement dans l’application, après les autres autorisations', () => {
    expect(pushPrompt({ ...granted, battery: false })).toBe('battery');
    expect(pushPrompt({ ...granted, battery: true })).toBe('');
    expect(pushPrompt({ ...granted, fullScreen: false, battery: false })).toBe('screen');
    expect(pushPrompt({ ...granted, native: false, battery: false })).toBe('');
    expect(pushPrompt({ ...granted, battery: undefined })).toBe('');
  });
});
