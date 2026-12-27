import { createFileRoute, Link } from "@tanstack/react-router";

import { ActionButton } from "@/components/common/ActionButton";
import { AppShell } from "@/components/layout/AppShell";
import { VideoPostList } from "@/components/video/VideoPostList";
import { listPosts } from "@/lib/posts.functions";
import { getShareSettings } from "@/lib/share-settings.functions";
import { shareDescription, shareTitle } from "@/lib/share-rules";
import { isoDuration, playedSeconds } from "@/lib/share-targets";

export const Route = createFileRoute("/p/$postId")({
  loader: async ({ params }) => {
    if (!UUID.test(params.postId)) return { post: null, showStats: true };
    const [posts, settings] = await Promise.all([
      listPosts({ data: { postId: params.postId } }).catch(() => []),
      getShareSettings().catch(() => null),
    ]);
    return { post: posts[0] ?? null, showStats: settings?.showStats ?? true };
  },
  head: ({ params, loaderData }) => {
    const url = `https://panu.site/p/${params.postId}`;
    const post = loaderData?.post;
    if (!post) {
      return {
        meta: [
          { title: "Publication — PANU" },
          { name: "description", content: "Une publication partagée sur PANU, la plateforme africaine numérique." },
          { property: "og:title", content: "Publication — PANU" },
          { property: "og:description", content: "Regardez cette publication sur PANU." },
          { property: "og:type", content: "website" },
          { property: "og:url", content: url },
          { name: "twitter:card", content: "summary" },
        ],
        links: [{ rel: "canonical", href: url }],
      };
    }
    const title = shareTitle(post);
    const description = shareDescription(post, loaderData.showStats);
    const hasImage = true;
    const image = `https://panu.site/api/public/og/${post.id}`;
    // Vidéo publique : adresse stable du fichier, pour que les plateformes reconnaissent une vidéo et non une photo.
    const video = post.kind === "video" && post.mediaUrl ? `https://panu.site/api/public/video/${post.id}` : null;
    const videoType = /\.webm$/i.test(post.mediaPath ?? "") ? "video/webm" : /\.mov$/i.test(post.mediaPath ?? "") ? "video/quicktime" : "video/mp4";
    const seconds = playedSeconds(post);
    return {
      meta: [
        { title },
        { name: "description", content: description },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        { property: "og:type", content: post.kind === "video" ? "video.other" : "article" },
        { property: "og:url", content: url },
        { property: "og:site_name", content: "PANU" },
        { name: "twitter:card", content: hasImage ? "summary_large_image" : "summary" },
        { name: "twitter:title", content: title },
        { name: "twitter:description", content: description },
        ...(hasImage
          ? [
              { property: "og:image", content: image },
              { name: "twitter:image", content: image },
              { property: "og:image:alt", content: title },
            ]
          : []),
        ...(video
          ? [
              { property: "og:video", content: video },
              { property: "og:video:url", content: video },
              { property: "og:video:secure_url", content: video },
              { property: "og:video:type", content: videoType },
              ...(seconds ? [{ property: "video:duration", content: String(Math.round(seconds)) }] : []),
              { property: "video:release_date", content: post.createdAt },
            ]
          : []),
      ],
      links: [{ rel: "canonical", href: url }],
      ...(video
        ? {
            scripts: [
              {
                type: "application/ld+json",
                children: JSON.stringify({
                  "@context": "https://schema.org",
                  "@type": "VideoObject",
                  name: title,
                  description,
                  thumbnailUrl: [image],
                  uploadDate: post.createdAt,
                  contentUrl: video,
                  url,
                  ...(seconds ? { duration: isoDuration(seconds) } : {}),
                  author: { "@type": "Person", name: post.authorDisplayName, url: `https://panu.site/@${post.authorUsername}` },
                  publisher: { "@type": "Organization", name: "PANU", url: "https://panu.site" },
                }),
              },
            ],
          }
        : {}),
    };
  },
  component: PostPage,
});

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function PostPage() {
  const { postId } = Route.useParams();
  const valid = UUID.test(postId);
  return (
    <AppShell title="Publication">
      {valid ? (
        <VideoPostList
          postId={postId}
          emptyTitle="Publication introuvable"
          emptyDescription="Elle a peut-être été supprimée par son créateur."
          emptyAction={
            <Link to="/">
              <ActionButton>Voir le fil PANU</ActionButton>
            </Link>
          }
        />
      ) : (
        <p className="px-4 py-16 text-center text-sm text-muted-foreground">Lien de publication invalide.</p>
      )}
    </AppShell>
  );
}
