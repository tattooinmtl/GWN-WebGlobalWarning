import { createFileRoute } from "@tanstack/react-router";

// Approximate visitor city from Vercel geo headers, then a short IP lookup.
// Used only to personalize the chat example chips — never prompts for GPS.
export const Route = createFileRoute("/api/visitor-place")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { visitorPlaceFromRequest } = await import("@/lib/atlas/visitor-place.server");
        const place = await visitorPlaceFromRequest(request);
        return Response.json(place, {
          headers: { "cache-control": "private, max-age=300" },
        });
      },
    },
  },
});
