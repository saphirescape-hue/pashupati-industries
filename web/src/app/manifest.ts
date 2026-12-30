import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Pasupati Corrugated Industry",
    short_name: "Pasupati Ops",
    description:
      "Corrugated box orders, stock ledgers, job cards, and purchasing for Pasupati Corrugated Industry.",
    start_url: "/",
    display: "standalone",
    background_color: "#f7f6f2",
    theme_color: "#0f766e",
  };
}
