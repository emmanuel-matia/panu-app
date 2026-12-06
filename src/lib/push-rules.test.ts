import { describe, expect, it } from 'vitest';
import { messagingSenderId, stalePushToken, callPushData } from './push-rules';

describe('FCM call rules', () => {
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