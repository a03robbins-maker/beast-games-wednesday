import type { MetadataRoute } from "next";

/** Lets members add the site to their home screen like an app. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Beast Games Wednesday",
    short_name: "Beast Games",
    description: "Five Wednesdays. One champion. Zero financial consequences.",
    start_url: "/",
    display: "standalone",
    background_color: "#07070b",
    theme_color: "#07070b",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
