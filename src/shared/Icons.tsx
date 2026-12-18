import type { SVGProps } from 'react';

export interface IconProps extends SVGProps<SVGSVGElement> {
  size?: number;
}

function baseProps(size: number, rest: SVGProps<SVGSVGElement>): SVGProps<SVGSVGElement> {
  return {
    width: size,
    height: size,
    viewBox: '0 0 20 20',
    fill: 'none',
    'aria-hidden': true,
    ...rest
  };
}

export function IconTimer({ size = 14, ...rest }: IconProps) {
  return (
    <svg {...baseProps(size, rest)}>
      <circle cx="10" cy="11" r="6.25" stroke="currentColor" strokeWidth="1.75" />
      <path
        d="M10 7.75V11l2.25 1.5M8 2.75h4"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function IconInfo({ size = 14, ...rest }: IconProps) {
  return (
    <svg {...baseProps(size, rest)}>
      <rect x="2.75" y="3.5" width="14.5" height="5" rx="1.75" stroke="currentColor" strokeWidth="1.75" />
      <rect x="2.75" y="11.5" width="6.25" height="5" rx="1.75" stroke="currentColor" strokeWidth="1.75" />
      <rect x="11" y="11.5" width="6.25" height="5" rx="1.75" stroke="currentColor" strokeWidth="1.75" />
    </svg>
  );
}

export function IconControl({ size = 14, ...rest }: IconProps) {
  return (
    <svg {...baseProps(size, rest)}>
      <path
        d="M3.5 6h13M3.5 14h13"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
      />
      <circle cx="7" cy="6" r="2" fill="currentColor" />
      <circle cx="13" cy="14" r="2" fill="currentColor" />
    </svg>
  );
}

export function IconEdit({ size = 12, ...rest }: IconProps) {
  return (
    <svg {...baseProps(size, rest)}>
      <path
        d="M13.5 3.5l3 3-9.25 9.25H4.25v-3L13.5 3.5z"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function IconCheck({ size = 12, ...rest }: IconProps) {
  return (
    <svg {...baseProps(size, rest)}>
      <path
        d="M4.25 10.5l3.75 3.75L15.75 6.5"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function IconMagnet({ size = 12, ...rest }: IconProps) {
  return (
    <svg {...baseProps(size, rest)}>
      <path
        d="M5.5 4.25v6a4.5 4.5 0 0 0 9 0v-6"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
      />
      <path
        d="M4 7h3M13 7h3"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function IconCloud({ size = 14, ...rest }: IconProps) {
  return (
    <svg {...baseProps(size, rest)}>
      <path
        d="M6.25 15.5h8a3.25 3.25 0 0 0 .45-6.47 4.75 4.75 0 0 0-9.15-1.18A3.5 3.5 0 0 0 6.25 15.5z"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function IconMusic({ size = 13, ...rest }: IconProps) {
  return (
    <svg {...baseProps(size, rest)}>
      <path
        d="M8 14.5V5.25l7.5-1.5v9.25"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="5.75" cy="14.5" r="2.25" stroke="currentColor" strokeWidth="1.75" />
      <circle cx="13.25" cy="13" r="2.25" stroke="currentColor" strokeWidth="1.75" />
    </svg>
  );
}

export function IconClose({ size = 12, ...rest }: IconProps) {
  return (
    <svg {...baseProps(size, rest)}>
      <path
        d="M5.5 5.5l9 9M14.5 5.5l-9 9"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function IconBackspace({ size = 15, ...rest }: IconProps) {
  return (
    <svg {...baseProps(size, rest)}>
      <path
        d="M7.5 4.75h8.75a1.5 1.5 0 0 1 1.5 1.5v7.5a1.5 1.5 0 0 1-1.5 1.5H7.5l-4.75-5.25L7.5 4.75z"
        stroke="currentColor"
        strokeWidth="1.65"
        strokeLinejoin="round"
      />
      <path
        d="M10.25 8l3.5 4M13.75 8l-3.5 4"
        stroke="currentColor"
        strokeWidth="1.65"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function IconGrip({ size = 13, ...rest }: IconProps) {
  return (
    <svg {...baseProps(size, rest)}>
      <circle cx="7" cy="5.5" r="1.3" fill="currentColor" />
      <circle cx="13" cy="5.5" r="1.3" fill="currentColor" />
      <circle cx="7" cy="10" r="1.3" fill="currentColor" />
      <circle cx="13" cy="10" r="1.3" fill="currentColor" />
      <circle cx="7" cy="14.5" r="1.3" fill="currentColor" />
      <circle cx="13" cy="14.5" r="1.3" fill="currentColor" />
    </svg>
  );
}

export function IconDisplay({ size = 14, ...rest }: IconProps) {
  return (
    <svg {...baseProps(size, rest)}>
      <rect x="2.75" y="3.75" width="14.5" height="10" rx="2" stroke="currentColor" strokeWidth="1.75" />
      <path
        d="M7 16.5h6M10 13.75v2.75"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function IconReset({ size = 14, ...rest }: IconProps) {
  return (
    <svg {...baseProps(size, rest)}>
      <path
        d="M4.25 8.5A6 6 0 1 1 5.5 13.75"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
      />
      <path
        d="M3.75 4.75v3.75H7.5"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function IconBrand({ size = 18, ...rest }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 128 128" fill="none" aria-hidden="true" {...rest}>
      <defs>
        <linearGradient id="kcoBrandBg" x1="16" y1="8" x2="112" y2="120" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#1E3A5F" />
          <stop offset="55%" stopColor="#0F233D" />
          <stop offset="100%" stopColor="#0B1320" />
        </linearGradient>
        <linearGradient id="kcoBrandGlass" x1="20" y1="30" x2="106" y2="96" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.97" />
          <stop offset="100%" stopColor="#D2EEFF" stopOpacity="0.90" />
        </linearGradient>
      </defs>
      <rect x="10" y="10" width="108" height="108" rx="26" fill="url(#kcoBrandBg)" stroke="rgba(255,255,255,0.25)" strokeWidth="4" />
      <rect x="22" y="34" width="84" height="58" rx="16" fill="url(#kcoBrandGlass)" />
      <rect x="33" y="47" width="40" height="11" rx="5.5" fill="#0078D4" />
      <rect x="33" y="65" width="58" height="9" rx="4.5" fill="#334155" fillOpacity="0.45" />
      <circle cx="90" cy="52.5" r="7" fill="#FBBF24" />
    </svg>
  );
}

export function IconPlus({ size = 14, ...rest }: IconProps) {
  return (
    <svg {...baseProps(size, rest)}>
      <path
        d="M10 4.5v11M4.5 10h11"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function IconTrash({ size = 14, ...rest }: IconProps) {
  return (
    <svg {...baseProps(size, rest)}>
      <path
        d="M4.5 6h11M8 6V4.5a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1V6M6.5 6v9a1.5 1.5 0 0 0 1.5 1.5h4a1.5 1.5 0 0 0 1.5-1.5V6"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
