import { Settings } from "lucide-react";

type NavIconProps = {
  className?: string;
  filled?: boolean;
};

const outlineProps = {
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.75,
  strokeLinecap: "round",
  strokeLinejoin: "round",
} as const;

const filledProps = {
  fill: "currentColor",
  stroke: "none",
} as const;

function Svg({
  children,
  className,
  filled,
}: NavIconProps & { children: React.ReactNode }) {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className={className}
      {...(filled ? filledProps : outlineProps)}
    >
      {children}
    </svg>
  );
}

const HOUSE_PATH =
  "M4 10.2 11.1 4a1.4 1.4 0 0 1 1.8 0L20 10.2V19a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 19z";
const HOUSE_DOOR = "M10.1 20.5v-5.3a1 1 0 0 1 1-1h1.8a1 1 0 0 1 1 1v5.3z";

export function HomeIcon(props: NavIconProps) {
  return (
    <Svg {...props}>
      {props.filled ? (
        <path d={`${HOUSE_PATH} ${HOUSE_DOOR}`} fillRule="evenodd" />
      ) : (
        <path d={HOUSE_PATH} />
      )}
    </Svg>
  );
}

export function PeopleIcon(props: NavIconProps) {
  return (
    <Svg {...props}>
      {props.filled ? (
        <>
          <circle cx="15.9" cy="8.2" r="2.7" />
          <path d="M15.7 14.6c3 .4 5.3 2.3 5.3 4.9 0 .6-.4 1-1 1h-3.6a6.9 6.9 0 0 0-2.1-4.5c.4-.5.9-1 1.4-1.4z" />
          <circle cx="8.6" cy="8.2" r="3.1" />
          <path d="M2.4 19.7c0-3.2 2.8-5.5 6.2-5.5s6.2 2.3 6.2 5.5c0 .5-.4.8-.8.8H3.2a.8.8 0 0 1-.8-.8z" />
        </>
      ) : (
        <>
          <circle cx="9" cy="8.1" r="3" />
          <path d="M3.5 19.5c0-2.9 2.4-5 5.5-5s5.5 2.1 5.5 5" />
          <path d="M14.8 5.4a3.1 3.1 0 0 1 0 5.2" />
          <path d="M16.5 14.4c2.4.5 4.2 2.2 4.2 4.6v.5" />
        </>
      )}
    </Svg>
  );
}

export function ChartIcon(props: NavIconProps) {
  return (
    <Svg {...props}>
      <rect x="4" y="13" width="3.6" height="7" rx="1.6" />
      <rect x="10.2" y="8.4" width="3.6" height="11.6" rx="1.6" />
      <rect x="16.4" y="4" width="3.6" height="16" rx="1.6" />
    </Svg>
  );
}

export function CalendarIcon(props: NavIconProps) {
  const dots = (
    <>
      <circle cx="8.3" cy="12.2" r="1.15" />
      <circle cx="11.4" cy="12.2" r="1.15" />
      <circle cx="14.5" cy="12.2" r="1.15" />
      <circle cx="8.3" cy="15.6" r="1.15" />
      <circle cx="11.4" cy="15.6" r="1.15" />
    </>
  );

  if (props.filled) {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true" className={props.className} fill="currentColor" stroke="none">
        <rect x="7.9" y="3.2" width="2" height="5.3" rx="1" />
        <rect x="13.9" y="3.2" width="2" height="5.3" rx="1" />
        <rect x="3.5" y="6.2" width="17" height="14" rx="4.6" />
        <g fill="var(--nav-accent, var(--accent))">{dots}</g>
      </svg>
    );
  }

  return (
    <Svg {...props}>
      <rect x="3.5" y="6.2" width="17" height="14" rx="4.6" />
      <path d="M7.9 6.2V4.2a1 1 0 0 1 2 0v2" />
      <path d="M13.9 6.2V4.2a1 1 0 0 1 2 0v2" />
      <g fill="currentColor" stroke="none">{dots}</g>
    </Svg>
  );
}

export function GridIcon(props: NavIconProps) {
  return (
    <Svg {...props}>
      <rect x="3.5" y="3.5" width="7.2" height="7.2" rx="2" />
      <rect x="13.3" y="3.5" width="7.2" height="7.2" rx="2" />
      <rect x="3.5" y="13.3" width="7.2" height="7.2" rx="2" />
      <rect x="13.3" y="13.3" width="7.2" height="7.2" rx="2" />
    </Svg>
  );
}

export function SettingsIcon({ className, filled }: NavIconProps) {
  return <Settings className={className} strokeWidth={filled ? 2 : 1.75} />;
}
