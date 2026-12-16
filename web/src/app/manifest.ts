import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Pashupati Industries Ops",
    short_name: "Pashupati Ops",
    description:
      "Corrugated box orders, stock ledgers, job cards, and purchasing for Pashupati Industries.",
    start_url: "/",
    display: "standalone",
    background_color: "#f7f6f2",
    theme_color: "#0f766e",
  };
}
