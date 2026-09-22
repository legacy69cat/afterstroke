import type { SVGProps } from "react";

export type IconName =
  | "home" | "patients" | "assessment" | "plan" | "session" | "report"
  | "bell" | "settings" | "calendar" | "message" | "progress" | "speech"
  | "movement" | "hand" | "cognitive" | "profile" | "logout" | "search"
  | "plus" | "arrow" | "check" | "warning" | "clock" | "pause" | "stop"
  | "play" | "pain" | "upload" | "mic" | "camera" | "filter" | "more"
  | "access" | "file" | "note" | "chevron";

const paths: Record<IconName, React.ReactNode> = {
  home: <><path d="m3 11 9-8 9 8"/><path d="M5 10v10h14V10"/><path d="M9 20v-6h6v6"/></>,
  patients: <><circle cx="9" cy="8" r="3"/><path d="M3 20v-2a5 5 0 0 1 5-5h2a5 5 0 0 1 5 5v2"/><path d="M16 4a3 3 0 0 1 0 6M18 13a4 4 0 0 1 3 4v2"/></>,
  assessment: <><path d="M6 3h12v18H6z"/><path d="M9 8h6M9 12h6M9 16h3"/></>,
  plan: <><rect x="4" y="5" width="16" height="16" rx="2"/><path d="M8 3v4M16 3v4M8 11h8M8 15h5"/></>,
  session: <><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></>,
  report: <><path d="M5 20V10M10 20V4M15 20v-7M20 20V7"/></>,
  bell: <><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9"/><path d="M10 21h4"/></>,
  settings: <><circle cx="12" cy="12" r="3"/><path d="M19 12a7 7 0 0 0-.1-1l2-1.5-2-3.4-2.4 1a8 8 0 0 0-1.7-1L14.5 3h-5l-.3 3.1a8 8 0 0 0-1.7 1l-2.4-1-2 3.4 2 1.5a7 7 0 0 0 0 2l-2 1.5 2 3.4 2.4-1a8 8 0 0 0 1.7 1l.3 3.1h5l.3-3.1a8 8 0 0 0 1.7-1l2.4 1 2-3.4-2-1.5a7 7 0 0 0 .1-1Z"/></>,
  calendar: <><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M8 3v4M16 3v4M3 10h18M8 14h2M14 14h2M8 18h2"/></>,
  message: <><path d="M4 4h16v13H8l-4 4Z"/><path d="M8 9h8M8 13h5"/></>,
  progress: <><path d="m4 17 5-5 4 3 7-8"/><path d="M15 7h5v5"/></>,
  speech: <><path d="M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3Z"/><path d="M5 11v1a7 7 0 0 0 14 0v-1M12 19v3"/></>,
  movement: <><circle cx="12" cy="4" r="2"/><path d="m9 22 2-7-3-3 2-5 4 2 3 4 4-1M11 15l5 2 2 5"/></>,
  hand: <><path d="M7 13V6a2 2 0 0 1 4 0v5-7a2 2 0 0 1 4 0v7-5a2 2 0 0 1 4 0v9a7 7 0 0 1-7 7h-1a7 7 0 0 1-6-3l-3-5a2 2 0 0 1 3-2Z"/></>,
  cognitive: <><path d="M9 4a4 4 0 0 0-4 4v1a4 4 0 0 0 0 6v1a4 4 0 0 0 4 4h3V4Z"/><path d="M15 4a4 4 0 0 1 4 4v1a4 4 0 0 1 0 6v1a4 4 0 0 1-4 4h-3V4M8 9h4M12 15h4"/></>,
  profile: <><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></>,
  logout: <><path d="M10 4H4v16h6M14 8l4 4-4 4M18 12H8"/></>,
  search: <><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></>,
  plus: <path d="M12 5v14M5 12h14"/>,
  arrow: <><path d="M5 12h14M14 7l5 5-5 5"/></>,
  check: <path d="m5 12 4 4L19 6"/>,
  warning: <><path d="M12 3 2 21h20Z"/><path d="M12 9v5M12 18h.01"/></>,
  clock: <><circle cx="12" cy="12" r="9"/><path d="M12 7v5l4 2"/></>,
  pause: <><path d="M9 5v14M15 5v14"/></>,
  stop: <rect x="6" y="6" width="12" height="12" rx="1"/>,
  play: <path d="m8 5 11 7-11 7Z"/>,
  pain: <><path d="M12 21s-8-4.8-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 10c0 6.2-8 11-8 11Z"/><path d="m13 8-3 5h4l-3 4"/></>,
  upload: <><path d="M12 16V4M7 9l5-5 5 5"/><path d="M4 15v5h16v-5"/></>,
  mic: <><rect x="9" y="3" width="6" height="12" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></>,
  camera: <><rect x="3" y="6" width="18" height="14" rx="2"/><path d="m8 6 2-3h4l2 3"/><circle cx="12" cy="13" r="4"/></>,
  filter: <path d="M3 5h18l-7 8v6l-4 2v-8Z"/>,
  more: <><circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/></>,
  access: <><circle cx="9" cy="8" r="3"/><path d="M3 20a6 6 0 0 1 12 0M17 11v8M13 15h8"/></>,
  file: <><path d="M6 3h8l4 4v14H6Z"/><path d="M14 3v5h5"/></>,
  note: <><path d="M5 4h14v16H5Z"/><path d="M8 8h8M8 12h8M8 16h5"/></>,
  chevron: <path d="m9 6 6 6-6 6"/>
};

export function Icon({ name, ...props }: { name: IconName } & SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
      {paths[name]}
    </svg>
  );
}
