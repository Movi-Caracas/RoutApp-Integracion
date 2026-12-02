interface WeatherIconProps {
  isDay: boolean;
}

export function WeatherIcon({ isDay }: WeatherIconProps) {
  if (isDay) {
    return (
      <svg
        viewBox="0 0 48 48"
        className="w-10 h-10"
        fill="none"
        stroke="currentColor"
        strokeWidth={2.2}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <circle cx="19" cy="19" r="7" stroke="#f59e0b" fill="#fbbf24" fillOpacity="0.25" />
        <line x1="19" y1="6" x2="19" y2="9" stroke="#f59e0b" />
        <line x1="19" y1="29" x2="19" y2="32" stroke="#f59e0b" />
        <line x1="6" y1="19" x2="9" y2="19" stroke="#f59e0b" />
        <line x1="10" y1="10" x2="12" y2="12" stroke="#f59e0b" />
        <line x1="26" y1="12" x2="28" y2="10" stroke="#f59e0b" />
        <path
          d="M22,34 L36,34 C39.5,34 42,31.5 42,28 C42,24.8 39.6,22.2 36.5,22 C35.5,17.8 31.8,15 27.5,15 C22.5,15 18.5,18.8 18.2,23.7 C15.8,24.4 14,26.6 14,29.2 C14,32 16.3,34 19,34 Z"
          fill="var(--bg-kiosk-top)"
        />
      </svg>
    );
  }

  return (
    <svg
      viewBox="0 0 48 48"
      className="w-10 h-10"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.2}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path
        d="M23,10 A10,10 0 1,0 33,21 A7.5,7.5 0 1,1 23,10 Z"
        stroke="#38bdf8"
        fill="#38bdf8"
        fillOpacity="0.2"
      />
      <circle cx="34" cy="11" r="1.2" fill="#fbbf24" stroke="none" />
      <circle cx="39" cy="17" r="1" fill="#fbbf24" stroke="none" />
      <path
        d="M16,36 L32,36 C35.3,36 38,33.5 38,30.2 C38,27.1 35.6,24.6 32.6,24.4 C31.6,20.6 28.2,18 24.2,18 C19.5,18 15.7,21.5 15.4,26.1 C13.1,26.8 11.5,28.9 11.5,31.4 C11.5,34 13.5,36 16,36 Z"
        fill="var(--bg-kiosk-top)"
      />
    </svg>
  );
}
