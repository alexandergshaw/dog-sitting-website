const icons = {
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
};

export function BookingIcon({ name }: { name: keyof typeof icons }) {
  return <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24"
    stroke="currentColor" fill="none" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
    {icons[name]}
  </svg>;
}
