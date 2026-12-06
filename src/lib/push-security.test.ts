import { describe, expect, it } from 'vitest';
import { createHmac } from 'node:crypto';
import { verifyPushWebhook, validReceiptProof } from './push.server';

describe('push authentication', () => {
  const secret = 'unit-test-only-not-a-project-credential';
  it('rejects unsigned dispatches and accepts the exact internal credential', () => {
    expect(verifyPushWebhook(null, secret)).toBe(false);
    expect(verifyPushWebhook('Bearer invalid', secret)).toBe(false);
    expect(verifyPushWebhook(`Bearer ${secret}`, secret)).toBe(true);
  });
  it('binds receipt capability to one delivery, not arbitrary records', () => {
    const id = '00000000-0000-0000-0000-000000000001';
    const proof = createHmac('sha256', secret).update(`push-receipt:${id}`).digest('hex');
    expect(validReceiptProof(id, proof, secret)).toBe(true);
    expect(validReceiptProof('00000000-0000-0000-0000-000000000002', proof, secret)).toBe(false);
    expect(validReceiptProof(id, '0'.repeat(64), secret)).toBe(false);
  });
});
