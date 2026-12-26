import type { SVGProps } from 'react';
import {
  faBath,
  faFaceSmile,
  faFlag,
  faHammer,
  faStopwatch,
  faWrench,
  type IconDefinition
} from '@fortawesome/free-solid-svg-icons';
import type { CloudTimerKindKey } from './timerLogic.ts';

export interface IconProps extends SVGProps<SVGSVGElement> {
  size?: number;
}

function baseProps(size: number, rest: SVGProps<SVGSVGElement>): SVGProps<SVGSVGElement> {
  return {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.75,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    'aria-hidden': true,
    ...rest
  };
}

export function IconTimer({ size = 17, ...rest }: IconProps) {
  return (
    <svg {...baseProps(size, rest)}>
      <path d="M20 14a8 8 0 1 1-16 0 8 8 0 1 1 16 0 M9 2h6 M12 14l3-4 M18 8l2-2" />
    </svg>
  );
}

export function IconGear({ size = 17, ...rest }: IconProps) {
  return (
    <svg {...baseProps(size, rest)}>
      <path d="M9 3l1-1h4l1 3 3 1 2-1 2 4-2 2v2l2 2-2 4-3-1-2 1-1 3h-4l-1-3-2-1-3 1-2-4 2-2v-2L2 9l2-4 3 1 2-1Z M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0" />
    </svg>
  );
}

export function IconInfo({ size = 17, ...rest }: IconProps) {
  return (
    <svg {...baseProps(size, rest)}>
      <path d="M3 4h18v16H3Z M3 10h18M10 10v10" />
    </svg>
  );
}

export function IconAutoWidth({ size = 17, ...rest }: IconProps) {
  return (
    <svg {...baseProps(size, rest)}>
      <path d="M2 4v16M22 4v16M5 12h14M9 8l-4 4 4 4M15 8l4 4-4 4" />
    </svg>
  );
}

export function IconControl({ size = 17, ...rest }: IconProps) {
  return (
    <svg {...baseProps(size, rest)}>
      <path d="M3 7h4m4 0h10M3 17h10m4 0h4M7 4h4v6H7ZM13 14h4v6h-4Z" />
    </svg>
  );
}

export function IconEdit({ size = 15, ...rest }: IconProps) {
  return (
    <svg {...baseProps(size, rest)}>
      <path d="M4 16 16 4l4 4L8 20l-5 1Z M14 6l4 4" />
    </svg>
  );
}

export function IconCheck({ size = 15, ...rest }: IconProps) {
  return (
    <svg {...baseProps(size, rest)}>
      <path d="M4 12l5 5L20 6" />
    </svg>
  );
}

export function IconCloud({ size = 17, ...rest }: IconProps) {
  return (
    <svg {...baseProps(size, rest)}>
      <path d="M7 19a5 5 0 0 1-1-10 7 7 0 0 1 14 2 4 4 0 0 1-1 8Z" />
    </svg>
  );
}

export function IconMusic({ size = 15, ...rest }: IconProps) {
  return (
    <svg {...baseProps(size, rest)}>
      <path d="M9 17V5l11-2v12M9 17a3 3 0 1 1-6 0 3 3 0 1 1 6 0 M20 15a3 3 0 1 1-6 0 3 3 0 1 1 6 0" />
    </svg>
  );
}

export function IconClose({ size = 15, ...rest }: IconProps) {
  return (
    <svg {...baseProps(size, rest)}>
      <path d="M6 6l12 12M18 6 6 18" />
    </svg>
  );
}

export function IconBackspace({ size = 16, ...rest }: IconProps) {
  return (
    <svg {...baseProps(size, rest)}>
      <path d="M9 5h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9l-6-7 6-7Z M12 9.5l5 5 M17 9.5l-5 5" />
    </svg>
  );
}

export function IconGrip({ size = 14, ...rest }: IconProps) {
  return (
    <svg {...baseProps(size, rest)}>
      <path d="M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01" />
    </svg>
  );
}

export function IconReset({ size = 17, ...rest }: IconProps) {
  return (
    <svg {...baseProps(size, rest)}>
      <path d="M3 5v6h6 M3 11a9 9 0 1 1 2 7" />
    </svg>
  );
}

export function IconPlus({ size = 15, ...rest }: IconProps) {
  return (
    <svg {...baseProps(size, rest)}>
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}

export function IconTrash({ size = 15, ...rest }: IconProps) {
  return (
    <svg {...baseProps(size, rest)}>
      <path d="M4 7h16 M9 7V4h6v3 M6 7v12a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V7" />
    </svg>
  );
}

const CLOUD_KIND_ICONS: Record<CloudTimerKindKey, IconDefinition> = {
  akashi: faWrench,
  expedition: faFlag,
  repair: faBath,
  build: faHammer,
  fatigue: faFaceSmile,
  manual: faStopwatch,
  other: faStopwatch
};

export function CloudKindIcon({
  kind,
  size = 15,
  ...rest
}: IconProps & { kind: CloudTimerKindKey }) {
  const def = CLOUD_KIND_ICONS[kind] ?? faStopwatch;
  const [w, h, , , svgPathData] = def.icon;
  const paths = Array.isArray(svgPathData) ? svgPathData : [svgPathData];
  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${w} ${h}`}
      fill="currentColor"
      aria-hidden="true"
      {...rest}
    >
      {paths.map((d, i) => (
        <path key={i} d={d} />
      ))}
    </svg>
  );
}
