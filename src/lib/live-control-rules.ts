import { z } from 'zod';

export const LIVE_CATEGORIES = { general: 'Général', discussion: 'Discussion', music: 'Musique', sport: 'Sport', business: 'Entrepreneuriat', education: 'Éducation', gaming: 'Jeux' } as const;
export const liveDetailsSchema = z.object({
  title: z.string().trim().max(100).default(''),
  description: z.string().trim().max(2000).default(''),
  category: z.enum(['general', 'discussion', 'music', 'sport', 'business', 'education', 'gaming']).default('general'),
});
export type LiveDetails = z.infer<typeof liveDetailsSchema>;
export function assertLiveModerator(actor: string, host: string, appointed: boolean) {
  if (actor !== host && !appointed) throw new Error('Modération non autorisée.');
}
export function assertFutureLive(date: string, now: number) {
  if (!Number.isFinite(Date.parse(date)) || Date.parse(date) <= now) throw new Error('Choisissez une date future.');
}
export function liveDuration(startedAt: string | null, now: number) {
  const seconds = startedAt ? Math.max(0, Math.floor((now - Date.parse(startedAt)) / 1000)) : 0;
  return `${Math.floor(seconds / 3600).toString().padStart(2, '0')}:${Math.floor(seconds / 60 % 60).toString().padStart(2, '0')}:${(seconds % 60).toString().padStart(2, '0')}`;
}