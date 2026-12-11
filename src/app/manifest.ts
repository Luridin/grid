import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Grid",
    short_name: "Grid",
    description:
      "Invite-only close-friend club for daily discipline, live streaks, and real check-ins.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#090b0f",
    theme_color: "#0b0d11",
    categories: ["social", "health", "lifestyle"],
    icons: [
      {
        src: "/icons/grid-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/grid-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/grid-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
