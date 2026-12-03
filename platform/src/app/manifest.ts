import type { MetadataRoute } from "next";

// Lets people add the site to their phone's home screen; it then opens full screen like an app.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Ultra Builders",
    short_name: "Ultra Builders",
    description: "Projects, schedules, punch lists and photos.",
    start_url: "/home",
    scope: "/",
    display: "standalone",
    background_color: "#1b1a1d",
    theme_color: "#1b1a1d",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon-maskable.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
