import { useRef, useState, type ChangeEvent } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { Camera, Globe, ImagePlus, Loader2, Lock, ShieldCheck, UserCheck } from "lucide-react";
import { toast } from "sonner";

import { ActionButton } from "@/components/common/ActionButton";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { GROUP_CATEGORIES, GROUP_DESCRIPTION_MAX, GROUP_NAME_MAX, GROUP_RULES_MAX, groupFormProblem } from "@/lib/group-rules";
import type { GroupDetail } from "@/lib/groups.functions";
import { validateImageFile } from "@/lib/media-rules";
import { uploadProfileImage } from "@/lib/profile-media";
import { cn } from "@/lib/utils";

const field = "mt-1 w-full rounded-xl border border-border bg-background px-3.5 py-3 text-sm font-normal text-foreground placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden";
type Picked = { file: File; url: string } | null;

function Choice({ checked, onSelect, icon: Icon, title, hint }: { checked: boolean; onSelect: () => void; icon: typeof Globe; title: string; hint: string }) {
  return (
    <button type="button" role="radio" aria-checked={checked} onClick={onSelect}
      className={cn("grid w-full grid-cols-[auto_minmax(0,1fr)] items-center gap-3 rounded-xl border p-3 text-left", checked ? "border-primary bg-primary/15" : "border-border bg-surface")}>
      <Icon className="size-5 text-electric" aria-hidden />
      <span className="min-w-0"><span className="block text-sm font-semibold">{title}</span><span className="block text-xs text-muted-foreground">{hint}</span></span>
    </button>
  );
}

/** Formulaire de création d'un groupe, réutilisé pour le modifier. */
export function GroupForm({ group }: { group?: GroupDetail }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const avatarInput = useRef<HTMLInputElement>(null);
  const coverInput = useRef<HTMLInputElement>(null);
  const [name, setName] = useState(group?.name ?? "");
  const [description, setDescription] = useState(group?.description ?? "");
  const [category, setCategory] = useState(group?.category ?? "Autre");
  const [rules, setRules] = useState(group?.rules ?? "");
  const [privacy, setPrivacy] = useState<"public" | "private">(group?.privacy ?? "public");
  const [joinMode, setJoinMode] = useState<"open" | "approval">(group?.joinMode ?? "open");
  const [avatar, setAvatar] = useState<Picked>(null);
  const [cover, setCover] = useState<Picked>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function pick(event: ChangeEvent<HTMLInputElement>, set: (value: Picked) => void, previous: Picked) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    const problem = validateImageFile(file);
    if (problem) { setError(problem); return; }
    if (previous) URL.revokeObjectURL(previous.url);
    setError(null);
    set({ file, url: URL.createObjectURL(file) });
  }

  async function submit() {
    if (!user || busy) return;
    const problem = groupFormProblem({ name, description, rules });
    if (problem) { setError(problem); return; }
    setBusy(true); setError(null);
    const uploaded: string[] = [];
    try {
      const avatarPath = avatar ? await uploadProfileImage("avatar", user.id, avatar.file) : (group?.avatarPath ?? null);
      if (avatar && avatarPath) uploaded.push(avatarPath);
      const coverPath = cover ? await uploadProfileImage("cover", user.id, cover.file) : (group?.coverPath ?? null);
      if (cover && coverPath) uploaded.push(coverPath);
      const values = { _name: name.trim(), _description: description.trim(), _category: category, _rules: rules.trim(), _privacy: privacy, _join_mode: joinMode };
      let id = group?.id;
      if (group) {
        // Les champs d'image vides gardent la valeur `null` attendue par la base.
        const { error: updateError } = await supabase.rpc("group_update", { _group: group.id, ...values, _avatar: avatarPath as string, _cover: coverPath as string });
        if (updateError) throw new Error("Modification non enregistrée. Vérifiez vos droits dans ce groupe.");
      } else {
        const { data, error: createError } = await supabase.rpc("group_create", { ...values, ...(avatarPath ? { _avatar: avatarPath } : {}), ...(coverPath ? { _cover: coverPath } : {}) });
        if (createError || !data) throw new Error(createError?.message.includes("5 groupes") ? "Vous avez déjà créé 5 groupes en 24 heures." : "Le groupe n'a pas pu être créé. Réessayez.");
        id = data;
      }
      await queryClient.invalidateQueries({ queryKey: ["groups"] });
      await queryClient.invalidateQueries({ queryKey: ["group"] });
      toast.success(group ? "Groupe modifié." : "Votre groupe est créé.");
      if (id) await navigate({ to: "/communautes/$groupId", params: { groupId: id } });
    } catch (e) {
      if (uploaded.length) await supabase.storage.from("avatars").remove(uploaded);
      setError(e instanceof Error ? e.message : "Enregistrement impossible.");
    } finally { setBusy(false); }
  }

  const coverUrl = cover?.url ?? group?.coverUrl ?? null;
  const avatarUrl = avatar?.url ?? group?.avatarUrl ?? null;
  return (
    <form className="px-3 pt-3 pb-8" onSubmit={(event) => { event.preventDefault(); void submit(); }}>
      <div className="relative">
        <button type="button" onClick={() => coverInput.current?.click()} aria-label="Choisir la photo de couverture" className="relative flex aspect-[3/1] w-full items-center justify-center overflow-hidden rounded-2xl border border-dashed border-border bg-surface-gradient text-sm font-medium text-muted-foreground">
          {coverUrl ? <img src={coverUrl} alt="" className="absolute inset-0 size-full object-cover" /> : null}
          <span className="relative inline-flex items-center gap-2 rounded-full bg-background/75 px-3 py-1.5 text-foreground"><ImagePlus className="size-4" />Photo de couverture</span>
        </button>
        <button type="button" onClick={() => avatarInput.current?.click()} aria-label="Choisir la photo de profil du groupe" className="absolute -bottom-8 left-4 flex size-20 items-center justify-center overflow-hidden rounded-2xl border-4 border-background bg-brand text-primary-foreground">
          {avatarUrl ? <img src={avatarUrl} alt="" className="size-full object-cover" /> : <Camera className="size-7" />}
        </button>
      </div>
      <input ref={coverInput} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(event) => pick(event, setCover, cover)} />
      <input ref={avatarInput} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(event) => pick(event, setAvatar, avatar)} />

      <div className="mt-12 space-y-4">
        <label className="block text-sm font-semibold">Nom du groupe
          <input value={name} maxLength={GROUP_NAME_MAX} onChange={(event) => setName(event.target.value)} placeholder="Ex : Entrepreneurs de Kinshasa" className={field} />
        </label>
        <label className="block text-sm font-semibold">Description
          <textarea value={description} maxLength={GROUP_DESCRIPTION_MAX} rows={3} onChange={(event) => setDescription(event.target.value)} placeholder="À quoi sert ce groupe ?" className={cn(field, "resize-y")} />
        </label>
        <label className="block text-sm font-semibold">Catégorie
          <select value={category} onChange={(event) => setCategory(event.target.value)} className={field}>
            {[...new Set([...GROUP_CATEGORIES, category])].map((item) => <option key={item} value={item}>{item}</option>)}
          </select>
        </label>
        <label className="block text-sm font-semibold">Règles du groupe
          <textarea value={rules} maxLength={GROUP_RULES_MAX} rows={4} onChange={(event) => setRules(event.target.value)} placeholder="Ex : respect de chacun, pas de publicité sans accord…" className={cn(field, "resize-y")} />
        </label>
        <fieldset>
          <legend className="text-sm font-semibold">Type de groupe</legend>
          <div role="radiogroup" aria-label="Type de groupe" className="mt-2 grid gap-2 sm:grid-cols-2">
            <Choice checked={privacy === "public"} onSelect={() => setPrivacy("public")} icon={Globe} title="Public" hint="Tout le monde voit les publications et les membres." />
            <Choice checked={privacy === "private"} onSelect={() => setPrivacy("private")} icon={Lock} title="Privé" hint="Seuls les membres voient les publications et les membres." />
          </div>
        </fieldset>
        <fieldset>
          <legend className="text-sm font-semibold">Adhésion</legend>
          <div role="radiogroup" aria-label="Adhésion" className="mt-2 grid gap-2 sm:grid-cols-2">
            <Choice checked={joinMode === "open"} onSelect={() => setJoinMode("open")} icon={UserCheck} title="Libre" hint="Chacun rejoint le groupe d'un appui." />
            <Choice checked={joinMode === "approval"} onSelect={() => setJoinMode("approval")} icon={ShieldCheck} title="Sur approbation" hint="Chaque demande est acceptée ou refusée par l'équipe du groupe." />
          </div>
        </fieldset>
        {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
        <ActionButton type="submit" disabled={busy} className="h-12 w-full gap-2 rounded-xl text-base">
          {busy ? <Loader2 className="size-4 animate-spin" /> : null}{group ? "Enregistrer les modifications" : "Créer le groupe"}
        </ActionButton>
      </div>
    </form>
  );
}
