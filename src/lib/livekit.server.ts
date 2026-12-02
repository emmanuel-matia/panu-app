// Server-only LiveKit Cloud access. Keys never leave the server.
import { AccessToken, RoomServiceClient, TrackSource, DataPacket_Kind } from 'livekit-server-sdk';

function env() {
  const url = process.env['LIVEKIT_URL'], key = process.env['LIVEKIT_API_KEY'], secret = process.env['LIVEKIT_API_SECRET'];
  if (!url || !key || !secret) throw new Error('Service de diffusion LiveKit non configuré.');
  return { url, key, secret, http: url.replace(/^wss:/, 'https:').replace(/^ws:/, 'http:') };
}
export const liveRoomName = (streamId: string) => `live-${streamId}`;
export const callRoomName = (callId: string) => `call-${callId}`;
export function liveKitUrl() { return env().url; }
export function roomService() { const e = env(); return new RoomServiceClient(e.http, e.key, e.secret); }

export type Grant = { publish: boolean; mic?: boolean; camera?: boolean; data?: boolean };
export function publishSources(g: Grant) {
  if (!g.publish) return [] as TrackSource[];
  const s: TrackSource[] = [];
  if (g.camera !== false) s.push(TrackSource.CAMERA);
  if (g.mic !== false) s.push(TrackSource.MICROPHONE);
  return s;
}
export async function mintToken(o: { room: string; identity: string; name: string; grant: Grant; ttlSeconds?: number }) {
  const e = env();
  const at = new AccessToken(e.key, e.secret, { identity: o.identity, name: o.name, ttl: o.ttlSeconds ?? 60 * 60 * 4 });
  const sources = publishSources(o.grant);
  at.addGrant({ room: o.room, roomJoin: true, canSubscribe: true, canPublish: sources.length > 0, canPublishSources: sources, canPublishData: o.grant.data ?? false, canUpdateOwnMetadata: false });
  return at.toJwt();
}
export async function ensureRoom(room: string, maxParticipants = 0) {
  await roomService().createRoom({ name: room, emptyTimeout: 300, departureTimeout: 60, maxParticipants });
}
export async function closeRoom(room: string) {
  try { await roomService().deleteRoom(room); } catch { /* already gone */ }
}
/** Change publish rights of someone already in the room; LiveKit unpublishes revoked sources. */
export async function setPublish(room: string, identity: string, g: Grant) {
  const sources = publishSources(g);
  try { await roomService().updateParticipant(room, identity, { permission: { canSubscribe: true, canPublish: sources.length > 0, canPublishSources: sources, canPublishData: g.data ?? true } }); }
  catch { /* participant not connected yet: the next token carries the rights */ }
}
export async function roomBroadcast(room: string, payload: unknown) {
  try { await roomService().sendData(room, new TextEncoder().encode(JSON.stringify(payload)), DataPacket_Kind.RELIABLE, { topic: 'panu' }); } catch { /* cosmetic only */ }
}
export async function roomParticipantCount(room: string) {
  try { return (await roomService().listParticipants(room)).length; } catch { return 0; }
}
