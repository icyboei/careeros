interface DoodleProps {
  className?: string;
}

/**
 * Lightweight, restrained hand-drawn monoline SVG illustrations for empty states,
 * onboarding intros, and the CareerOS assistant experience.
 */
export function GraduationCapDoodle({ className = "h-12 w-12" }: DoodleProps) {
  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <path
        d="M8 27L32 16L56 27L32 38L8 27Z"
        fill="#f0fdfa"
        stroke="#334155"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M18 32V43C18 46.5 24.5 50 32 50C39.5 50 46 46.5 46 43V32"
        stroke="#334155"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M52 29V42"
        stroke="#0f766e"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      <circle cx="52" cy="44" r="2.2" fill="#d97706" />
    </svg>
  );
}

export function BookPencilDoodle({ className = "h-12 w-12" }: DoodleProps) {
  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <path
        d="M12 18C12 15.8 13.8 14 16 14H31V50H16C13.8 50 12 48.2 12 46V18Z"
        fill="#fef3c7"
        fillOpacity="0.45"
        stroke="#334155"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M31 14H46C48.2 14 50 15.8 50 18V46C50 48.2 48.2 50 46 50H31"
        stroke="#334155"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M18 24H25M18 31H24M37 24H44"
        stroke="#0f766e"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      <path
        d="M41 44L54 27L57 29.5L44 46.5L39 48.5L41 44Z"
        fill="#f0fdfa"
        stroke="#334155"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function CalendarDoodle({ className = "h-12 w-12" }: DoodleProps) {
  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <rect
        x="11"
        y="16"
        width="42"
        height="36"
        rx="6"
        fill="#ffffff"
        stroke="#334155"
        strokeWidth="1.8"
      />
      <path
        d="M11 26H53M21 11V20M43 11V20"
        stroke="#334155"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      <circle cx="24" cy="36" r="2.2" fill="#0f766e" />
      <circle cx="34" cy="36" r="2" fill="#cbd5e1" />
      <circle cx="43" cy="36" r="2" fill="#cbd5e1" />
      <circle cx="24" cy="44" r="2" fill="#cbd5e1" />
      <circle cx="34" cy="44" r="2.4" fill="#d97706" />
    </svg>
  );
}

export function MagnifierDoodle({ className = "h-12 w-12" }: DoodleProps) {
  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <circle
        cx="28"
        cy="28"
        r="15"
        fill="#f0fdfa"
        stroke="#334155"
        strokeWidth="1.8"
      />
      <path
        d="M39 39L52 52"
        stroke="#334155"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      <path
        d="M22 25C23.2 21.8 26.2 20 29.5 20.5"
        stroke="#0f766e"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      <circle cx="48" cy="18" r="2" fill="#d97706" />
    </svg>
  );
}

export function DocumentDoodle({ className = "h-12 w-12" }: DoodleProps) {
  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <path
        d="M17 10H38L49 21V52C49 53.7 47.7 55 46 55H17C15.3 55 14 53.7 14 52V13C14 11.3 15.3 10 17 10Z"
        fill="#ffffff"
        stroke="#334155"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <path d="M38 10V21H49" stroke="#334155" strokeWidth="1.8" />
      <path
        d="M22 30H40M22 37H37M22 44H32"
        stroke="#0f766e"
        strokeWidth="1.7"
        strokeLinecap="round"
      />
      <circle cx="41" cy="44" r="2.2" fill="#d97706" />
    </svg>
  );
}

export function LightbulbDoodle({ className = "h-12 w-12" }: DoodleProps) {
  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <path
        d="M32 14C23.5 14 17 20.5 17 29C17 34.8 20.4 39.2 24 42.3V46H40V42.3C43.6 39.2 47 34.8 47 29C47 20.5 40.5 14 32 14Z"
        fill="#fef3c7"
        fillOpacity="0.6"
        stroke="#334155"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <path
        d="M26 51H38M28 55H36"
        stroke="#334155"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      <path
        d="M32 6V9M12 29H9M55 29H52M17 14L15 12M47 14L49 12"
        stroke="#d97706"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function RoadmapDoodle({ className = "h-12 w-12" }: DoodleProps) {
  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <path
        d="M12 49C18 35 29 45 36 29C41 18 49 20 53 15"
        stroke="#0f766e"
        strokeWidth="2"
        strokeLinecap="round"
        strokeDasharray="3.5 4"
      />
      <circle cx="12" cy="49" r="3.5" fill="#fef3c7" stroke="#334155" strokeWidth="1.7" />
      <circle cx="35" cy="30" r="3.5" fill="#f0fdfa" stroke="#334155" strokeWidth="1.7" />
      <circle cx="53" cy="15" r="4" fill="#d97706" stroke="#334155" strokeWidth="1.7" />
    </svg>
  );
}

export function TargetDoodle({ className = "h-12 w-12" }: DoodleProps) {
  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <circle cx="31" cy="33" r="19" fill="#f0fdfa" stroke="#334155" strokeWidth="1.8" />
      <circle cx="31" cy="33" r="11" stroke="#0f766e" strokeWidth="1.7" />
      <circle cx="31" cy="33" r="3.5" fill="#d97706" />
      <path
        d="M33 31L51 13M45 13H51V19"
        stroke="#334155"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function AssistantBotDoodle({ className = "h-12 w-12" }: DoodleProps) {
  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <path
        d="M32 10V17"
        stroke="#334155"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      <circle cx="32" cy="9" r="3" fill="#d97706" />
      <rect
        x="14"
        y="18"
        width="36"
        height="30"
        rx="12"
        fill="#f0fdfa"
        stroke="#334155"
        strokeWidth="1.8"
      />
      <circle cx="25" cy="32" r="2.6" fill="#0f766e" />
      <circle cx="39" cy="32" r="2.6" fill="#0f766e" />
      <path
        d="M26 39C28 41.5 36 41.5 38 39"
        stroke="#334155"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      <path
        d="M22 54H42"
        stroke="#cbd5e1"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}
