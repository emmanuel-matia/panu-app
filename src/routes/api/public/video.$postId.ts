import { createFileRoute } from "@tanstack/react-router";

import { listPosts } from "@/lib/posts.functions";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Adresse vidéo stable pour les aperçus de liens (Facebook, Messenger, WhatsApp…) : les liens signés expirent.
// Ne sert que les vidéos visibles par un visiteur anonyme via list_posts (ni privées, ni réservées aux abonnés).
export const Route = createFileRoute("/api/public/video/$postId")({
  server: {
    handlers: {
      GET: async ({ params, request }) => {
        if (!UUID.test(params.postId)) return new Response("Not found", { status: 404 });
        const posts = await listPosts({ data: { postId: params.postId } }).catch(() => []);
        const post = posts[0];
        if (!post || post.kind !== "video" || !post.mediaUrl) return new Response("Not found", { status: 404 });
        const range = request.headers.get("range");
        const res = await fetch(post.mediaUrl, range ? { headers: { Range: range } } : {}).catch(() => null);
        if (!res || (!res.ok && res.status !== 206)) return new Response("Not found", { status: 404 });
        const headers = new Headers({ "Accept-Ranges": "bytes", "Cache-Control": "public, max-age=300" });
        for (const name of ["content-type", "content-length", "content-range"]) {
          const value = res.headers.get(name);
          if (value) headers.set(name, value);
        }
        if (!headers.has("content-type")) headers.set("content-type", "video/mp4");
        return new Response(res.body, { status: res.status, headers });
      },
    },
  },
});
