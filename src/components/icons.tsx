/** Outline icons, always decorative: the button or count beside them names itself (sr-only text). */
function Icon({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  // A size passed in replaces the default: both in one class list, the CSS order picks one.
  const size = /(^|\s)h-/.test(className) ? "" : "h-6 w-6";
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className={`${size} shrink-0 ${className}`}
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {children}
    </svg>
  );
}

export function ArrowLeftIcon() {
  return (
    <Icon>
      <path d="M19 12H5M11 6l-6 6 6 6" />
    </Icon>
  );
}

export function ArrowRightIcon() {
  return (
    <Icon>
      <path d="M5 12h14M13 6l6 6-6 6" />
    </Icon>
  );
}

export function CalendarIcon({ className }: { className?: string }) {
  return (
    <Icon className={className}>
      <rect x="3" y="5" width="18" height="16" rx="2" />
      <path d="M3 10h18M8 3v4M16 3v4" />
    </Icon>
  );
}

export function SearchIcon() {
  return (
    <Icon>
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-4-4" />
    </Icon>
  );
}

/*
 * Day-count icons. Light and Dark draw outlines only; Arturo and Sera (`sun:`) fill them with the
 * club's colours: dark green umbrella with an orange stripe, yellow sunbed, orange deckchair. The
 * outline stays in the text colour, so each icon keeps 3:1 against the page (WCAG 1.4.11).
 */
export function UmbrellaIcon() {
  return (
    <Icon>
      <path d="M2.5 11a9.5 9.5 0 0 1 19 0Z" className="sun:fill-[#1f3d2b]" />
      <path d="M12 1.5C10 4 9.5 7 9.5 11h5c0-4-.5-7-2.5-9.5Z" className="sun:fill-[#e8862a]" />
      <path d="M12 11v10" />
    </Icon>
  );
}

function SunbedShape() {
  return (
    <>
      <path d="M2 10.5h10l4.5-7 4.5 2.5-5 9.5H2Z" className="sun:fill-[#ffc300]" />
      <path d="M5 15.5v4.5M14 15.5v4.5" />
    </>
  );
}

export function SunbedIcon() {
  return (
    <Icon>
      <SunbedShape />
    </Icon>
  );
}

/** A sunbed with a box: the venue's sunbeds in storage (ADR 0021). */
export function SunbedStockIcon() {
  return (
    <Icon>
      <SunbedShape />
      <path d="M15 14h7.5v7.5H15Z" className="fill-background" />
      <path d="M15 17h7.5M17.75 17v1.5h2v-1.5" />
    </Icon>
  );
}

export function DeckchairIcon() {
  return (
    <Icon>
      <path d="M4 2.5h4.5l4 9.5h7.5v4H10Z" className="sun:fill-[#e8862a]" />
      <path d="M6 16l-2 5M17 16l3 5M8 16l9 5" />
    </Icon>
  );
}

export function LogoutIcon() {
  return (
    <Icon>
      <path d="M14 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h7a2 2 0 0 0 2-2v-3" />
      <path d="M9 12h12M17 8l4 4-4 4" />
    </Icon>
  );
}

export function ChevronDownIcon() {
  return (
    <Icon>
      <path d="M6 9l6 6 6-6" />
    </Icon>
  );
}

export function CheckIcon() {
  return (
    <Icon>
      <path d="M5 12l5 5 9-10" />
    </Icon>
  );
}

/** Two waves, drawn on each side of the sea band. Wider than the other icons. */
export function WavesIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 40 20"
      className="h-4 w-8 shrink-0 sm:h-5 sm:w-10"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
    >
      <path d="M2 7c4-4 8-4 12 0s8 4 12 0 8-4 12 0M2 15c4-4 8-4 12 0s8 4 12 0 8-4 12 0" />
    </svg>
  );
}

export function CloseIcon() {
  return (
    <Icon>
      <path d="M6 6l12 12M18 6 6 18" />
    </Icon>
  );
}

export function UserIcon() {
  return (
    <Icon>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21c0-4 4-6 8-6s8 2 8 6" />
    </Icon>
  );
}

/** A one-day booking on the map (ADR 0035). */
export function SunIcon({ className }: { className?: string }) {
  return (
    <Icon className={className}>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
    </Icon>
  );
}

/** A season pass on the map (ADR 0035). */
export function StarIcon({ className }: { className?: string }) {
  return (
    <Icon className={className}>
      <path d="M12 3l2.8 5.7 6.2.9-4.5 4.4 1 6.2-5.5-2.9-5.5 2.9 1-6.2L3 9.6l6.2-.9z" />
    </Icon>
  );
}

/** Checked in today (ADR 0035). */
export function UserCheckIcon({ className }: { className?: string }) {
  return (
    <Icon className={className}>
      <circle cx="9" cy="7" r="4" />
      <path d="M3 21v-2a4 4 0 0 1 4-4h4M15 19l2 2 4-4" />
    </Icon>
  );
}

/** Did not arrive by the hold time (ADR 0035). */
export function ClockXIcon({ className }: { className?: string }) {
  return (
    <Icon className={className}>
      <path d="M20.9 13A9 9 0 1 0 13 20.9M12 7v5l2 2M16 16l5 5M21 16l-5 5" />
    </Icon>
  );
}

/**
 * A jester's hat: three floppy points with bells over a zigzag band, solid so it reads at badge
 * size. The white outline separates the points on the badge's white (ADR 0036).
 */
export function JokerIcon({ className }: { className?: string }) {
  return (
    <Icon className={className}>
      <g
        transform="translate(12 12) scale(0.9) translate(-12 -12)"
        fill="currentColor"
        stroke="#fff"
        strokeWidth="0.9"
        paintOrder="stroke"
      >
        <path d="M11 15C10.6 6.6 3.6 4.8 1.2 12.6C3 10.6 5.6 10.6 6.6 15Z" />
        <path d="M13 15C13.6 6.8 20.4 5 22.8 12.6C21 10.6 18.4 10.8 17.4 15Z" />
        <path d="M10.2 15C9.6 5.4 13.6 0.8 20.4 2.4C15.6 3.8 13.2 7.8 14 15Z" />
        <circle cx="1.6" cy="14.6" r="2" />
        <circle cx="22.4" cy="14.6" r="2" />
        <circle cx="20.6" cy="2.8" r="2" />
        <path d="M5.6 15.4L7.7 13.9L9.8 15.4L12 13.9L14.2 15.4L16.3 13.9L18.4 15.4V20.2Q12 21.8 5.6 20.2Z" />
      </g>
    </Icon>
  );
}

/** A person walking: a walkway on the map (ADR 0034). */
export function WalkIcon({ className }: { className?: string }) {
  return (
    <Icon className={className}>
      <circle cx="13" cy="4" r="1" />
      <path d="M7 21l3-4M16 21l-2-4-3-3 1-6M6 12l2-3 4-1 3 3 3 1" />
    </Icon>
  );
}
