import React from 'react';

export function RobotLogo({ size = 40 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className="shrink-0"
    >
      <circle cx="32" cy="32" r="30" fill="#38BDF8" fillOpacity="0.22" stroke="#7DD3FC" strokeWidth="2.5" />
      <line x1="32" y1="11" x2="32" y2="18" stroke="#BAE6FD" strokeWidth="2.5" strokeLinecap="round" />
      <circle cx="32" cy="10" r="3" fill="#E0F2FE" />
      <rect x="16" y="19" width="32" height="24" rx="8" fill="#E0F2FE" />
      <rect x="20" y="24" width="24" height="14" rx="4.5" fill="#1E3A8A" />
      <circle cx="27" cy="31" r="2.7" fill="#38BDF8" />
      <circle cx="37" cy="31" r="2.7" fill="#38BDF8" />
      <path d="M26 48C26 45.2 28.6 43 32 43C35.4 43 38 45.2 38 48" stroke="#E0F2FE" strokeWidth="3" strokeLinecap="round" />
      <rect x="11" y="27" width="4" height="8" rx="2" fill="#BAE6FD" />
      <rect x="49" y="27" width="4" height="8" rx="2" fill="#BAE6FD" />
    </svg>
  );
}

export function CircuitSvgOverlay({ showCenterEmblem = false }: { showCenterEmblem?: boolean }) {
  return (
    <svg
      className="pointer-events-none absolute inset-0 h-full w-full opacity-30"
      xmlns="http://www.w3.org/2000/svg"
      preserveAspectRatio="xMidYMid slice"
      viewBox="0 0 1200 800"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="pcbLine" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#60A5FA" stopOpacity="0.8" />
          <stop offset="100%" stopColor="#93C5FD" stopOpacity="0.15" />
        </linearGradient>
      </defs>
      <g stroke="url(#pcbLine)" strokeWidth="1.5" fill="none">
        <path d="M0 120 H180 L230 170 H420" />
        <path d="M0 165 H140 L195 220 H360 L410 270 H540" />
        <path d="M120 0 V90 L170 140 H310" />
        <path d="M280 0 V110 L340 170 V300" />
        <path d="M0 540 H190 L260 470 H470" />
        <path d="M0 640 H260 L330 570 H590 L650 630 H920" />
        <path d="M480 800 V640 L540 580 H760 L830 510 H1020" />
        <path d="M720 0 V140 L790 210 H1040 L1110 280 H1200" />
        <path d="M880 0 V100 L940 160 H1200" />
        <path d="M620 420 H840 L900 360 H1140" />
        <path d="M980 800 V610 L1040 550 H1200" />
        <circle cx="420" cy="170" r="4" fill="#93C5FD" />
        <circle cx="540" cy="270" r="4" fill="#93C5FD" />
        <circle cx="310" cy="140" r="3.5" fill="#93C5FD" />
        <circle cx="470" cy="470" r="4" fill="#93C5FD" />
        <circle cx="920" cy="630" r="4" fill="#93C5FD" />
        <circle cx="1020" cy="510" r="4" fill="#93C5FD" />
        <circle cx="1140" cy="360" r="4" fill="#93C5FD" />
        <circle cx="170" cy="140" r="3" fill="#60A5FA" />
        <circle cx="260" cy="470" r="3" fill="#60A5FA" />
      </g>
      {showCenterEmblem && (
        <g transform="translate(260, 480)">
          <rect
            x="-76"
            y="-76"
            width="152"
            height="152"
            rx="24"
            stroke="#93C5FD"
            strokeOpacity="0.45"
            strokeWidth="2"
            fill="#1D4ED8"
            fillOpacity="0.18"
          />
          <text
            x="0"
            y="24"
            textAnchor="middle"
            fill="#DBEAFE"
            fillOpacity="0.88"
            fontSize="74"
            fontWeight="700"
            letterSpacing="4"
            fontFamily="Plus Jakarta Sans, sans-serif"
          >
            AI
          </text>
        </g>
      )}
    </svg>
  );
}
