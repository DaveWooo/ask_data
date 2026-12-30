import React from 'react';

interface IconProps {
  size?: number;
  className?: string;
}

const base = (size = 16, className?: string) => ({
  width: size,
  height: size,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.55,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  className,
  style: { flexShrink: 0 },
  'aria-hidden': true,
});

export const IconMenu = ({ size, className }: IconProps) => (
  <svg {...base(size, className)}><path d="M4 7h16M4 12h16M4 17h16" /></svg>
);
export const IconFolder = ({ size, className }: IconProps) => (
  <svg {...base(size, className)}><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /></svg>
);
export const IconChevronsUD = ({ size = 14, className }: IconProps) => (
  <svg {...base(size, className)}><path d="m7 15 5 5 5-5" /><path d="m7 9 5-5 5 5" /></svg>
);
export const IconChevronDown = ({ size = 14, className }: IconProps) => (
  <svg {...base(size, className)}><path d="m6 9 6 6 6-6" /></svg>
);
export const IconChevronLeft = ({ size = 14, className }: IconProps) => (
  <svg {...base(size, className)}><path d="m15 18-6-6 6-6" /></svg>
);
export const IconArrowLeft = ({ size, className }: IconProps) => (
  <svg {...base(size, className)}><path d="M19 12H5" /><path d="m12 19-7-7 7-7" /></svg>
);
export const IconArrowUp = ({ size, className }: IconProps) => (
  <svg {...base(size, className)} strokeWidth={1.85}><path d="m5 12 7-7 7 7" /><path d="M12 19V5" /></svg>
);
export const IconArrowUpRight = ({ size = 14, className }: IconProps) => (
  <svg {...base(size, className)}><path d="M7 17 17 7" /><path d="M7 7h10v10" /></svg>
);
export const IconSettings = ({ size, className }: IconProps) => (
  <svg {...base(size, className)}><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.604.852.997 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" /></svg>
);
export const IconHome = ({ size, className }: IconProps) => (
  <svg {...base(size, className)}><path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5.5v-6.5h-5V21H4a1 1 0 0 1-1-1z" /></svg>
);
export const IconSparkles = ({ size, className }: IconProps) => (
  <svg {...base(size, className)}><path d="m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3z" /></svg>
);
export const IconChartBar = ({ size, className }: IconProps) => (
  <svg {...base(size, className)}><path d="M3 3v18h18" /><rect x="7" y="12" width="3" height="6" rx="0.5" /><rect x="12" y="8" width="3" height="10" rx="0.5" /><rect x="17" y="5" width="3" height="13" rx="0.5" /></svg>
);
export const IconCanvas = ({ size, className }: IconProps) => (
  <svg {...base(size, className)}><rect x="3" y="4" width="6" height="6" rx="1" /><rect x="15" y="4" width="6" height="6" rx="1" /><rect x="9" y="14" width="6" height="6" rx="1" /><path d="M9 7h6M6 10v2a2 2 0 0 0 2 2h1M18 10v2a2 2 0 0 1-2 2h-1" /></svg>
);
export const IconWand = ({ size, className }: IconProps) => (
  <svg {...base(size, className)}><path d="m15 4-1 1 5 5 1-1-5-5Z" /><path d="m14 5-9.5 9.5a2.1 2.1 0 0 0 3 3L17 8" /><path d="M5 4v2M4 5h2M19 14v2M18 15h2" /></svg>
);
export const IconBolt = ({ size, className }: IconProps) => (
  <svg {...base(size, className)}><path d="M13 2 3 14h8l-1 8 10-12h-8l1-8z" /></svg>
);
export const IconChat = ({ size = 14, className }: IconProps) => (
  <svg {...base(size, className)}><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" /></svg>
);
export const IconDatabase = ({ size, className }: IconProps) => (
  <svg {...base(size, className)}><ellipse cx="12" cy="5" rx="8" ry="3" /><path d="M4 5v6c0 1.66 3.58 3 8 3s8-1.34 8-3V5" /><path d="M4 11v6c0 1.66 3.58 3 8 3s8-1.34 8-3v-6" /></svg>
);
export const IconMetrics = ({ size, className }: IconProps) => (
  <svg {...base(size, className)}><path d="M12 2 2 7l10 5 10-5-10-5Z" /><path d="m2 17 10 5 10-5" /><path d="m2 12 10 5 10-5" /></svg>
);
export const IconTable = ({ size, className }: IconProps) => (
  <svg {...base(size, className)}><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M3 10h18M9 4v16" /></svg>
);
export const IconUsers = ({ size, className }: IconProps) => (
  <svg {...base(size, className)}><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M22 21v-2a4 4 0 0 0-3-3.87" /><path d="M16 3.13a4 4 0 0 1 0 7.75" /></svg>
);
export const IconShield = ({ size, className }: IconProps) => (
  <svg {...base(size, className)}><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" /><path d="m9 12 2 2 4-4" /></svg>
);
export const IconCpu = ({ size, className }: IconProps) => (
  <svg {...base(size, className)}><rect x="6" y="6" width="12" height="12" rx="2" /><path d="M9 1v3M15 1v3M9 20v3M15 20v3M20 9h3M20 15h3M1 9h3M1 15h3" /></svg>
);
export const IconSearch = ({ size = 15, className }: IconProps) => (
  <svg {...base(size, className)}><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
);
export const IconPlus = ({ size = 14, className }: IconProps) => (
  <svg {...base(size, className)} strokeWidth={2}><path d="M12 5v14M5 12h14" /></svg>
);
export const IconClose = ({ size = 15, className }: IconProps) => (
  <svg {...base(size, className)} strokeWidth={1.8}><path d="M18 6 6 18M6 6l12 12" /></svg>
);
export const IconCheck = ({ size = 14, className }: IconProps) => (
  <svg {...base(size, className)} strokeWidth={2}><path d="M20 6 9 17l-5-5" /></svg>
);
export const IconLock = ({ size = 14, className }: IconProps) => (
  <svg {...base(size, className)}><rect x="4" y="11" width="16" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></svg>
);
export const IconClock = ({ size, className }: IconProps) => (
  <svg {...base(size, className)}><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>
);
export const IconBell = ({ size, className }: IconProps) => (
  <svg {...base(size, className)}><path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" /><path d="M13.73 21a2 2 0 0 1-3.46 0" /></svg>
);
export const IconDoc = ({ size, className }: IconProps) => (
  <svg {...base(size, className)}><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><path d="M14 2v6h6M8 13h8M8 17h5" /></svg>
);
export const IconTrash = ({ size = 15, className }: IconProps) => (
  <svg {...base(size, className)}><path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6" /></svg>
);
export const IconCode = ({ size, className }: IconProps) => (
  <svg {...base(size, className)}><path d="m8 6-6 6 6 6" /><path d="m16 6 6 6-6 6" /></svg>
);
export const IconThumbsUp = ({ size = 14, className }: IconProps) => (
  <svg {...base(size, className)}><path d="M7 10v12" /><path d="M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88Z" /></svg>
);
export const IconThumbsDown = ({ size = 14, className }: IconProps) => (
  <svg {...base(size, className)}><path d="M17 14V2" /><path d="M9 18.12 10 14H4.17a2 2 0 0 1-1.92-2.56l2.33-8A2 2 0 0 1 6.5 2H20a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-2.76a2 2 0 0 0-1.79 1.11L12 22a3.13 3.13 0 0 1-3-3.88Z" /></svg>
);
export const IconCopy = ({ size = 14, className }: IconProps) => (
  <svg {...base(size, className)}><rect x="9" y="9" width="13" height="13" rx="2" /><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" /></svg>
);
export const IconFlask = ({ size, className }: IconProps) => (
  <svg {...base(size, className)}><path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 1.75 3h10.5A2 2 0 0 0 19 18l-5-9V3" /></svg>
);
export const IconList = ({ size, className }: IconProps) => (
  <svg {...base(size, className)}><path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" /></svg>
);
export const IconHelp = ({ size, className }: IconProps) => (
  <svg {...base(size, className)}><circle cx="12" cy="12" r="9" /><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" /><path d="M12 17h.01" /></svg>
);
export const IconGlobe = ({ size, className }: IconProps) => (
  <svg {...base(size, className)}><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3a15 15 0 0 1 0 18M12 3a15 15 0 0 0 0 18" /></svg>
);
export const IconShare = ({ size = 14, className }: IconProps) => (
  <svg {...base(size, className)}><circle cx="18" cy="5" r="3" /><circle cx="6" cy="12" r="3" /><circle cx="18" cy="19" r="3" /><path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4" /></svg>
);
export const IconDownload = ({ size = 14, className }: IconProps) => (
  <svg {...base(size, className)}><path d="M12 3v12m0 0-4-4m4 4 4-4M4 19h16" /></svg>
);
export const IconRefresh = ({ size = 14, className }: IconProps) => (
  <svg {...base(size, className)}><path d="M21 12a9 9 0 1 1-3-6.7L21 8" /><path d="M21 3v5h-5" /></svg>
);
export const IconUser = ({ size, className }: IconProps) => (
  <svg {...base(size, className)}><circle cx="12" cy="8" r="4" /><path d="M4 20c1.5-4 14.5-4 16 0" /></svg>
);
export const IconBuilding = ({ size, className }: IconProps) => (
  <svg {...base(size, className)}><rect x="4" y="3" width="16" height="18" rx="1" /><path d="M9 7h2M13 7h2M9 11h2M13 11h2M9 15h6v6H9z" /></svg>
);
export const IconAlert = ({ size = 14, className }: IconProps) => (
  <svg {...base(size, className)}><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z" /><path d="M12 9v4M12 17h.01" /></svg>
);
export const IconSave = ({ size = 14, className }: IconProps) => (
  <svg {...base(size, className)}><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z" /><path d="M17 21v-8H7v8M7 3v5h8" /></svg>
);
export const IconPin = ({ size = 14, className }: IconProps) => (
  <svg {...base(size, className)}><path d="M12 17v5" /><path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16h14v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z" /></svg>
);
export const IconClone = ({ size = 14, className }: IconProps) => (
  <svg {...base(size, className)}><rect x="9" y="9" width="13" height="13" rx="2" /><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" /></svg>
);
export const IconQuote = ({ size = 14, className }: IconProps) => (
  <svg {...base(size, className)}><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" /><path d="M8 9h8M8 13h5" /></svg>
);
export const IconSun = ({ size = 15, className }: IconProps) => (
  <svg {...base(size, className)}><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2m-7.07-17.07 1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2m-15.66 6.36-1.41 1.41M19.07 4.93l-1.41 1.41" /></svg>
);
export const IconMoon = ({ size = 15, className }: IconProps) => (
  <svg {...base(size, className)}><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" /></svg>
);
export const IconRotate = ({ size = 14, className }: IconProps) => (
  <svg {...base(size, className)}><path d="M3 12a9 9 0 1 0 3-6.7L3 8" /><path d="M3 3v5h5" /></svg>
);
