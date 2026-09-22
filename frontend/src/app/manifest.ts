import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "RehabBridge",
    short_name: "RehabBridge",
    description: "Персональная платформа домашней реабилитации",
    start_url: "/login",
    display: "standalone",
    background_color: "#f4f7f5",
    theme_color: "#102923"
  };
}
