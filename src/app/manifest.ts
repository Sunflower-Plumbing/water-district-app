import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Water District Alerts",
    short_name: "Water Alerts",
    description: "Water service alerts and problem reporting.",
    start_url: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#1d6fd1",
    icons: [
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml" },
    ],
  };
}
