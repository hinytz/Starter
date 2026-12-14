const PATHS = {
  play: <path d="M7 4.5v15l12-7.5z" fill="currentColor" stroke="none" />,
  stop: <rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor" stroke="none" />,
  restart: <path d="M20 12a8 8 0 1 1-2.6-5.9M20 3v5h-5" />,
  plus: <path d="M12 5v14M5 12h14" />,
  home: <path d="M3 11.5 12 4l9 7.5M5.5 10v10h13V10" />,
  more: <path d="M5 12h.01M12 12h.01M19 12h.01" strokeWidth="3" />,
  close: <path d="m6 6 12 12M18 6 6 18" />,
  search: <path d="M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zm5 12 4 4" />,
  copy: <path d="M9 9h11v11H9zM5 15H4V4h11v1" />,
  clear: <path d="M4 7h16M9 7V4h6v3m-9 0 1 13h10l1-13" />,
  external: <path d="M14 4h6v6M20 4l-9 9M18 14v6H4V6h6" />,
  gauge: <path d="M4 18a9 9 0 1 1 16 0M12 14l4-4" />,
  prompt: <path d="M14 3H6v18h12V7zM14 3v4h4M9 12h6M9 16h6" />,
  bullets: <path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01" />,
  numbers: <path d="M10 6h10M10 12h10M10 18h10M4 4.5 5.5 4v5M4 15h2.5L4 20h2.5" />,
  tasks: <path d="M11 6h9M11 17h9M3 6l2 2 3-4M3 17l2 2 3-4" />,
  quote: <path d="M4 5v14M9 7h11M9 12h11M9 17h7" />,
  codeblock: <path d="m8 7-5 5 5 5M16 7l5 5-5 5" />,
  link: <path d="M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1" />,
  table: <path d="M4 5h16v14H4zM4 10h16M10 10v9" />,
  divider: <path d="M4 12h16M8 6h8M8 18h8" />,
  undo: <path d="M9 7 4 12l5 5M4 12h11a5 5 0 0 1 5 5v1" />,
  redo: <path d="m15 7 5 5-5 5M20 12H9a5 5 0 0 0-5 5v1" />,
  send: <path d="M21 3 10 14M21 3l-7 18-4-7-7-4z" />,
  chevron: <path d="m6 9 6 6 6-6" />,
  terminal: <path d="m5 8 4 4-4 4M12 17h7" />
}

export type IconName = keyof typeof PATHS

export function Icon({ name, size = 16 }: { name: IconName; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {PATHS[name]}
    </svg>
  )
}
