import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { parseGroupRole, type GroupRole } from "./group-rules";
import type { FeedPost } from "./posts.functions";
import { mapPostRows, withPublicEngagement } from "./posts.server";
import { AVATAR_THUMB_PX, createViewerServerClient, signStoragePaths } from "./supabase-public.server";

export type GroupSummary = {
  id: string; name: string; description: string; category: string; privacy: "public" | "private"; joinMode: "open" | "approval";
  avatarUrl: string | null; membersCount: number; myRole: GroupRole | null; myPending: "request" | "invite" | null; disabled: boolean;
};
export type GroupDetail = GroupSummary & {
  rules: string; avatarPath: string | null; coverPath: string | null; coverUrl: string | null; createdAt: string; myPermissions: string[];
  /** Faux : groupe privé vu par une personne qui n'en est pas membre. */
  canView: boolean;
  /** Désactivé par l'équipe PANU : le propriétaire ne peut pas le réactiver lui-même. */
  disabledByStaff: boolean; disabledReason: string | null;
  /** Demandes d'adhésion en attente, pour qui gère les membres. */
  pendingRequests: number;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Les images d'un groupe sont dans le dossier du membre qui les a envoyées (vérifié par la base à l'enregistrement). */
const owned = (path: string | null) => ({ path, ownerId: path?.split("/")[0] ?? "" });
const privacy = (value: string) => (value === "private" ? "private" : "public");
const joinMode = (value: string) => (value === "approval" ? "approval" : "open");
const pending = (value: string | null) => (value === "request" || value === "invite" ? value : null);

/** Groupes à découvrir, mes groupes ou mes invitations, avec recherche. */
export const fetchGroups = createServerFn({ method: "GET" })
  .inputValidator((input: unknown) => z.object({ scope: z.enum(["discover", "mine", "invitations"]).default("discover"), q: z.string().max(80).optional(), offset: z.number().int().min(0).max(10000).optional() }).parse(input ?? {}))
  .handler(async ({ data }): Promise<GroupSummary[]> => {
    const { data: rows, error } = await createViewerServerClient().rpc("list_groups", { _scope: data.scope, ...(data.q?.trim() ? { _q: data.q.trim() } : {}), _offset: data.offset ?? 0, _limit: 30 });
    if (error) { console.error(error); throw new Error("Impossible de charger les groupes pour le moment."); }
    const avatars = await signStoragePaths("avatars", (rows ?? []).map((row) => owned(row.avatar_path)), undefined, AVATAR_THUMB_PX);
    return (rows ?? []).map((row) => ({
      id: row.id, name: row.name, description: row.description, category: row.category, privacy: privacy(row.privacy), joinMode: joinMode(row.join_mode),
      avatarUrl: row.avatar_path ? (avatars.get(row.avatar_path) ?? null) : null, membersCount: row.members_count,
      myRole: parseGroupRole(row.my_role), myPending: pending(row.my_pending), disabled: Boolean(row.disabled),
    }));
  });

/** Présentation d'un groupe ; `null` si l'adresse ne désigne aucun groupe. */
export const fetchGroup = createServerFn({ method: "GET" })
  .inputValidator((input: unknown) => z.object({ id: z.string().max(60) }).parse(input))
  .handler(async ({ data }): Promise<GroupDetail | null> => {
    if (!UUID.test(data.id)) return null;
    const { data: rows, error } = await createViewerServerClient().rpc("get_group", { _id: data.id });
    if (error) { console.error(error); throw new Error("Impossible de charger ce groupe pour le moment."); }
    const row = rows?.[0];
    if (!row) return null;
    const images = await signStoragePaths("avatars", [owned(row.avatar_path), owned(row.cover_path)]);
    return {
      id: row.id, name: row.name, description: row.description, category: row.category, rules: row.rules, privacy: privacy(row.privacy), joinMode: joinMode(row.join_mode),
      avatarPath: row.avatar_path, coverPath: row.cover_path,
      avatarUrl: row.avatar_path ? (images.get(row.avatar_path) ?? null) : null, coverUrl: row.cover_path ? (images.get(row.cover_path) ?? null) : null,
      createdAt: row.created_at, membersCount: row.members_count, myRole: parseGroupRole(row.my_role), myPermissions: row.my_permissions ?? [], myPending: pending(row.my_pending), canView: Boolean(row.can_view),
      disabled: Boolean(row.disabled), disabledByStaff: Boolean(row.disabled_by_staff), disabledReason: row.disabled_reason ?? null, pendingRequests: row.pending_requests ?? 0,
    };
  });

/** Fil d'un groupe : la base ne renvoie rien à qui n'a pas le droit de voir le groupe. */
export const fetchGroupPosts = createServerFn({ method: "GET" })
  .inputValidator((input: unknown) => z.object({ groupId: z.string().uuid(), offset: z.number().int().min(0).max(100000).default(0), limit: z.number().int().min(1).max(30).default(30) }).parse(input))
  .handler(async ({ data }): Promise<FeedPost[]> => {
    const { data: rows, error } = await createViewerServerClient().rpc("list_group_posts", { _group: data.groupId, _offset: data.offset, _limit: data.limit });
    if (error) { console.error(error); throw new Error("Impossible de charger les publications du groupe."); }
    return withPublicEngagement(await mapPostRows(rows ?? []));
  });
