import { createFileRoute } from "@tanstack/react-router";

// Space feeds for both pages: CNEOS fireballs, JPL asteroid close approaches, Launch Library 2 launches.
// Cached hard on the server and at Vercel's CDN so visitors never hit the upstream APIs directly.
export const Route = createFileRoute("/api/space")({
  server: {
    handlers: {
      GET: async () => {
        const { getSpacePayload } = await import("@/lib/space/feeds.server");
        const payload = await getSpacePayload();
        return Response.json(payload, {
          headers: { "cache-control": "public, max-age=300, s-maxage=1800, stale-while-revalidate=86400" },
        });
      },
    },
  },
});
