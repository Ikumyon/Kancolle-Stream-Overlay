import { useCallback, useRef, type PointerEvent as ReactPointerEvent, type RefObject } from 'react';
import { clampPosition } from '../../shared/storage.ts';

interface UsePointerDragOptions {
  panelRef: RefObject<HTMLDivElement | null>;
  scale: number;
  left: number;
  top: number;
  onMove: (left: number, top: number) => void;
  onEnd: (left: number, top: number) => void;
}

export function usePointerDrag({
  panelRef,
  scale,
  left,
  top,
  onMove,
  onEnd
}: UsePointerDragOptions) {
  const activeIdRef = useRef<number | null>(null);
  const startPtrRef = useRef({ x: 0, y: 0 });
  const startPosRef = useRef({ left: 0, top: 0 });
  const latestPosRef = useRef<{ left: number; top: number } | null>(null);

  const onPointerDown = useCallback(
    (e: ReactPointerEvent<HTMLElement>) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      if ((e.target as HTMLElement).closest('button, input, select')) return;
      e.preventDefault();

      const handle = e.currentTarget;
      activeIdRef.current = e.pointerId;
      handle.setPointerCapture?.(e.pointerId);
      startPtrRef.current = { x: e.clientX, y: e.clientY };
      startPosRef.current = { left, top };
      latestPosRef.current = null;
    },
    [left, top]
  );

  const onPointerMove = useCallback(
    (e: ReactPointerEvent<HTMLElement>) => {
      if (e.pointerId !== activeIdRef.current) return;
      e.preventDefault();
      const panel = panelRef.current;
      const rect = panel?.getBoundingClientRect();
      const w = rect ? rect.width : (panel?.offsetWidth ?? 200) * scale;
      const h = rect ? rect.height : (panel?.offsetHeight ?? 80) * scale;

      const dx = e.clientX - startPtrRef.current.x;
      const dy = e.clientY - startPtrRef.current.y;
      const clamped = clampPosition(
        startPosRef.current.left + dx,
        startPosRef.current.top + dy,
        w,
        h,
        window.innerWidth,
        window.innerHeight
      );
      if (
        !latestPosRef.current &&
        clamped.left === startPosRef.current.left &&
        clamped.top === startPosRef.current.top
      ) return;
      latestPosRef.current = clamped;
      onMove(clamped.left, clamped.top);
    },
    [onMove, panelRef, scale]
  );

  const finishDrag = useCallback(
    (e: ReactPointerEvent<HTMLElement>) => {
      if (e.pointerId !== activeIdRef.current) return;
      const handle = e.currentTarget;
      if (handle.hasPointerCapture?.(e.pointerId)) {
        handle.releasePointerCapture(e.pointerId);
      }
      activeIdRef.current = null;
      const latestPos = latestPosRef.current;
      latestPosRef.current = null;
      if (latestPos) onEnd(latestPos.left, latestPos.top);
    },
    [onEnd]
  );

  return {
    onPointerDown,
    onPointerMove,
    onPointerUp: finishDrag,
    onPointerCancel: finishDrag,
    onLostPointerCapture: finishDrag
  };
}
