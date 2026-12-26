import { useEffect, useRef, useState, type PointerEvent } from 'react';
import type { OverlaySettings } from '../../shared/types.ts';

export type InputTargetId = 'manual' | 'condCurr' | 'condTgt' | 'mapMajor' | 'mapMinor' | 'mapSub';

interface Slide {
  id: InputTargetId;
  pointer: number;
  lastY: number;
  edge: number;
  time: number;
  start: number;
  value: number;
  max: number;
  left: number;
  top: number;
}

type InputEvent = PointerEvent<HTMLInputElement>;
const rowHeight = 34;

function displayValue(value: number, max: number) {
  return value < 0 || (max === 999 && value === 0) ? '' : String(value);
}

export function useNumberSlide(
  enabled: boolean,
  settings: OverlaySettings,
  commit: (id: InputTargetId, value: string) => void
) {
  const current = useRef<Slide | null>(null);
  const [preview, setPreview] = useState<Slide | null>(null);

  function cancel() {
    current.current = null;
    setPreview(null);
  }

  useEffect(() => {
    if (!enabled) {
      cancel();
      return;
    }
    window.addEventListener('blur', cancel);
    return () => window.removeEventListener('blur', cancel);
  }, [enabled]);

  // 画面端で指を止めても、離さずに残りの候補を選べるようにする。
  const edge = preview?.edge ?? 0;
  useEffect(() => {
    if (!edge || !enabled) return;
    const timer = window.setInterval(() => {
      const slide = current.current;
      if (!slide || slide.edge !== edge) return;
      const value = Math.round(slide.value) + edge;
      if (value < (slide.max === 999 ? 0 : -1) || value > slide.max) return;
      current.current = { ...slide, value };
      setPreview(current.current);
    }, 180);
    return () => window.clearInterval(timer);
  }, [edge, enabled]);

  function begin(id: InputTargetId, e: InputEvent) {
    if (!enabled || !e.isPrimary || e.button !== 0 || current.current) return;
    e.preventDefault();
    const input = e.currentTarget;
    input.setPointerCapture(e.pointerId);
    input.focus({ preventScroll: true });
    input.select();
    const rect = input.getBoundingClientRect();
    const max = id === 'manual' ? 999 : id.startsWith('map') ? 9 : 54;
    const start = input.value === '' && max !== 999 ? -1 : Number(input.value);
    const slide = {
      id, pointer: e.pointerId, lastY: e.clientY, time: e.timeStamp, start, value: start, max, edge: 0,
      left: Math.max(4, Math.min(window.innerWidth - 76, rect.left >= 104 ? rect.left - 100 : rect.right + 28)),
      top: Math.max(4, Math.min(window.innerHeight - 252, rect.top + rect.height / 2 - 124))
    };
    current.current = slide;
    setPreview(slide);
  }

  function move(e: InputEvent) {
    const slide = current.current;
    if (!slide || slide.pointer !== e.pointerId) return;
    const dy = e.clientY - slide.lastY;
    const speed = Math.abs(dy) / Math.max(1, e.timeStamp - slide.time);
    const boost = settings.slideAcceleration && slide.max !== 9
      ? Math.min(1, Math.max(0, speed - 0.45)) * (slide.max === 999 ? 9 : 4) * settings.slideStrength / 100
      : 0;
    const delta = dy * (settings.slideReverse ? -1 : 1) * (1 + boost) * settings.slideSensitivity / (100 * rowHeight);
    const value = Math.max(slide.max === 999 ? 0 : -1, Math.min(slide.max, slide.value + delta));
    const atEdge = e.clientY <= 16 || e.clientY >= window.innerHeight - 16;
    const outward = e.clientY <= 16 ? dy < 0 : dy > 0;
    const edge = atEdge && outward ? Math.sign(delta) : dy === 0 ? slide.edge : 0;
    current.current = { ...slide, lastY: e.clientY, time: e.timeStamp, value, edge };
    setPreview(current.current);
  }

  function finish(e: InputEvent) {
    if (current.current?.pointer !== e.pointerId) return;
    if (e.type === 'pointerup') {
      move(e);
      const { id, value, start, max } = current.current;
      if (Math.round(value) !== start) commit(id, displayValue(Math.round(value), max));
    }
    cancel();
  }

  const selected = Math.round(preview?.value ?? 0);
  const rail = enabled && preview && (
    <div className="kco-slide-rail" aria-hidden="true" style={{ left: preview.left, top: preview.top }}>
      {Array.from({ length: 9 }, (_, i) => {
        const n = selected + 4 - i;
        const valid = n >= (preview.max === 999 ? 0 : -1) && n <= preview.max;
        return (
          <div key={n} className={n === selected ? 'is-selected' : ''}
            style={{ transform: `translateY(${(preview.value - selected - 1) * rowHeight}px)` }}>
            {valid ? displayValue(n, preview.max) || '空欄' : ''}
          </div>
        );
      })}
    </div>
  );

  return {
    begin, cancel, rail, target: preview?.id,
    handlers: {
      onPointerMove: move, onPointerUp: finish, onPointerCancel: finish, onLostPointerCapture: finish
    }
  };
}
