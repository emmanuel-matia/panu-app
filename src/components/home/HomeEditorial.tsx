import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ArrowRight, Flame, ImageIcon, Play, Trophy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { compactCount } from "@/components/video/time";
import { videoPostsKey } from "@/components/video/VideoPostList";
import { featuredSport } from "@/lib/home-interface-rules";
import { listPosts, type FeedPost } from "@/lib/posts.functions";

function PostImage({ post }: { post: FeedPost }) {
  const image = post.kind === "image" ? post.mediaUrl : post.coverUrl;
  return image ? <img src={image} alt={post.title} loading="lazy" className="absolute inset-0 size-full object-cover" /> : (
    <div className="absolute inset-0 flex items-center justify-center bg-surface"><ImageIcon className="size-8 text-accent" /></div>
  );
}

export function HomeSportBanner() {
  const query = useQuery({ queryKey: [...videoPostsKey(), "recent", "", ""], queryFn: () => listPosts({ data: { mode: "recent" } }), staleTime: 5 * 60 * 1000 });
  const post = featuredSport(query.data ?? []);
  return (
    <section aria-label="PANU Sport" className="px-3 py-1.5">
      {post ? (
        <Link to="/p/$postId" params={{ postId: post.id }} className="relative block aspect-[2.7/1] min-h-32 overflow-hidden rounded-2xl border border-border bg-surface">
          <PostImage post={post} />
          <div className="absolute inset-0 bg-gradient-to-r from-media-scrim via-media-scrim to-transparent" />
          <div className="relative flex h-full max-w-[85%] flex-col justify-center gap-1.5 p-4 text-on-media">
            <span className="flex items-center gap-2 text-xs font-bold"><Trophy className="size-4 text-gold" /> PANU SPORT</span>
            <h2 className="line-clamp-2 text-xl font-bold">{post.title}</h2>
            <span className="flex items-center gap-2 text-sm font-semibold">Voir la publication <ArrowRight className="size-4" /></span>
          </div>
        </Link>
      ) : (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-border bg-surface-gradient px-4 py-3">
          <div className="min-w-0 space-y-0.5"><h2 className="flex items-center gap-2 text-lg font-bold"><Trophy className="size-5 text-gold" /> PANU SPORT</h2>
            <p className="text-sm text-muted-foreground">{query.isError ? "Les publications sportives sont indisponibles pour le moment." : query.isPending ? "Chargement des publications sportives…" : "Aucune publication sportive disponible."}</p>
          </div>
          <Button asChild variant="outline" size="icon" className="shrink-0 rounded-full"><Link to="/decouvrir" search={{ categorie: "Sport" }} aria-label="Découvrir le sport"><ArrowRight /></Link></Button>
        </div>
      )}
    </section>
  );
}

export function HomeTrends() {
  const query = useQuery({ queryKey: [...videoPostsKey(), "trending", "", ""], queryFn: () => listPosts({ data: { mode: "trending" } }), staleTime: 5 * 60 * 1000 });
  return (
    <section aria-label="Tendances" className="space-y-2 py-1.5">
      <div className="flex items-center justify-between gap-2 px-3"><h2 className="flex items-center gap-2 text-lg font-bold"><Flame className="size-5 text-destructive" /> Tendances</h2>
        <Link to="/decouvrir" className="flex items-center gap-1 text-xs font-bold text-electric">Voir tout <ArrowRight className="size-4" /></Link></div>
      {query.data?.length ? <div className="flex gap-2 overflow-x-auto px-3 pb-1 [scrollbar-width:none]">
        {query.data.slice(0, 8).map((post) => <Link key={post.id} to="/p/$postId" params={{ postId: post.id }} className="relative aspect-[3/4] w-36 shrink-0 overflow-hidden rounded-xl border border-border bg-surface sm:w-40">
          <PostImage post={post} /><div className="absolute inset-0 bg-gradient-to-t from-media-scrim to-transparent" />
          <div className="absolute inset-x-0 bottom-0 space-y-1 p-3 text-on-media"><span className="flex items-center gap-1 text-xs font-semibold"><Play className="size-3" /> {compactCount(post.viewsCount)} vues</span><p className="line-clamp-2 text-sm font-bold">{post.title}</p></div>
        </Link>)}
      </div> : <p role={query.isError ? "alert" : undefined} className="px-4 text-sm text-muted-foreground">{query.isError ? "Impossible de charger les tendances." : query.isPending ? "Chargement des tendances…" : "Aucune tendance pour le moment."}</p>}
    </section>
  );
}