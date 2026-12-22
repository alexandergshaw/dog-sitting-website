const icons = {
  once: <path d="M3 8h18M8 2v4m8-4v4M6 4h12a3 3 0 0 1 3 3v11a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3Zm4.5 9L12 12v5" />,
  repeat: <path d="m15 2 4 4-4 4M4 11v-1a4 4 0 0 1 4-4h11M9 22l-4-4 4-4m11-1v1a4 4 0 0 1-4 4H5" />,
  paw: <><ellipse cx="4" cy="10" rx="2.1" ry="2.7" transform="rotate(-20 4 10)" /><ellipse cx="20" cy="10" rx="2.1" ry="2.7" transform="rotate(20 20 10)" /><ellipse cx="9" cy="5" rx="2.1" ry="2.9" /><ellipse cx="15" cy="5" rx="2.1" ry="2.9" /><path d="M12 11c-2.4 0-3.3 2.1-4.8 3.9C3.6 19.3 6.3 22.8 10 21c1.6-.8 2.4-.8 4 0 3.7 1.8 6.4-1.7 2.8-6.1C15.3 13.1 14.4 11 12 11Z" /></>,
  daycare: <><circle cx="12" cy="12" r="4.4" /><path d="M12 1v2.5M12 20.5V23M1 12h2.5M20.5 12H23M4.2 4.2 6 6M18 18l1.8 1.8M4.2 19.8 6 18M18 6l1.8-1.8" /></>,
  boarding: <path d="M20.9 14.1A9.4 9.4 0 0 1 10 3.2a9.1 9.1 0 1 0 10.9 10.9ZM17 1.7v5.6M14.2 4.5h5.6M21 8.5v2.3M19.85 9.65h2.3" />,
  check: <path d="m5 12 5 5 9-10" />,
  date: <><rect x="3" y="5" width="18" height="16" rx="2.5" /><path d="M7.5 3v4M16.5 3v4M3 10h18" /></>,
  time: <><circle cx="12" cy="12" r="9" /><path d="M12 6.5V12l3.5 2" /></>,
  zone: <><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c-6 5-6 13 0 18 6-5 6-13 0-18Z" /></>,
  info: <><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 7.5v.1" /></>,
  down: <path d="m6 9 6 6 6-6" />,
  next: <path d="m9 5 7 7-7 7" />,
  previous: <path d="m15 5-7 7 7 7" />,
  arrow: <path d="M3 12h17m-7-7 7 7-7 7" />,
  text: <><path d="M4.2 16.7A8.6 8.6 0 0 1 2 11C2 6 6.4 2.5 12 2.5S22 6 22 11s-4.5 8.7-10 8.7c-1.3 0-2.6-.2-3.8-.6L3 21.5z" /><path d="M8 11h.01M12 11h.01M16 11h.01" strokeWidth="2.5" /></>,
  edit: <path d="m4 16 13-13a2.1 2.1 0 0 1 3 0l1 1a2.1 2.1 0 0 1 0 3L8 20l-5 1 1-5Zm10.8-10.8 4 4" />,
  bookmark: <path d="M5 5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16l-7-4-7 4Z" />,
  add: <path d="M12 4v16M4 12h16" />,
  remove: <path d="m6 6 12 12M6 18 18 6" />,
};

export function BookingIcon({ name }: { name: keyof typeof icons }) {
  return <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24"
    stroke="currentColor" fill="none" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
    {icons[name]}
  </svg>;
}
