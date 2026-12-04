import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Üst Akıl",
    short_name: "Üst Akıl",
    description: "Günün istatistik tabanlı maç önerileri",
    start_url: "/",
    display: "standalone",
    background_color: "#0f1411",
    theme_color: "#0f1411",
    icons: [
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/logo.svg", sizes: "any", type: "image/svg+xml" },
    ],
  };
}
