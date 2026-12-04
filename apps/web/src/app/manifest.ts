import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "GOU Attendance",
    short_name: "GOU Attend",
    description: "Offline-ready class attendance for Godfrey Okoye University.",
    start_url: "/",
    display: "standalone",
    background_color: "#f4f6fb",
    theme_color: "#113791",
    orientation: "portrait",
    icons: [
      {
        src: "/gou-university-icon-192.png",
        sizes: "192x192",
        type: "image/png",
      },
      {
        src: "/gou-university-icon-512.png",
        sizes: "512x512",
        type: "image/png",
      },
    ],
  };
}
