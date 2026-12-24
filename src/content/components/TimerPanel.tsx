import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent
} from 'react';
import { IconTimer } from '../../shared/Icons.tsx';
import type { TimerEngineState } from '../hooks/useTimerEngine.ts';
import { usePointerDrag } from '../hooks/usePointerDrag.ts';

interface TimerPanelProps {
  visible: boolean;
  frame: boolean;
  clickThrough: boolean;
  scale: number;
  left: number;
  top: number;
  width: number;
  height: number;
  timer: TimerEngineState;
  onPositionMove: (left: number, top: number) => void;
  onPositionEnd: (left: number, top: number) => void;
  onResizeChange: (width: number, height: number) => void;
  onResizeEnd: (width: number, height: number) => void;
}

export const TimerPanel = memo(function TimerPanel({
  visible,
  frame,
  clickThrough,
  scale,
  left,
  top,
  width,
  height,
  timer,
  onPositionMove,
  onPositionEnd,
  onResizeChange,
  onResizeEnd
}: TimerPanelProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const stackRef = useRef<HTMLDivElement>(null);
  const [fontSizePx, setFontSizePx] = useState<number>(42);

  const resizeActiveIdRef = useRef<number | null>(null);
  const resizeStartRef = useRef({ x: 0, y: 0, w: width, h: height });
  const latestSizeRef = useRef({ w: width, h: height });
  latestSizeRef.current = { w: width, h: height };

  const dragHandlers = usePointerDrag({
    panelRef,
    scale,
    left,
    top,
    onMove: onPositionMove,
    onEnd: onPositionEnd
  });

  const fitContent = useCallback(() => {
    const body = bodyRef.current;
    const stack = stackRef.current;
    const panel = panelRef.current;
    if (!body || !stack || !panel || body.clientWidth <= 0 || body.clientHeight <= 0) return;

    const bodyRect = body.getBoundingClientRect();
    const cs = getComputedStyle(body);
    const scaleX = body.offsetWidth > 0 ? bodyRect.width / body.offsetWidth : 1;
    const scaleY = body.offsetHeight > 0 ? bodyRect.height / body.offsetHeight : 1;
    const hPad = (parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight)) * scaleX;
    const vPad = (parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom)) * scaleY;
    const availW = Math.max(8, bodyRect.width - hPad);
    const availH = Math.max(8, bodyRect.height - vPad);

    const refSize = 100;
    panel.style.setProperty('--kco-timer-font-size', `${refSize}px`);
    const stackRect = stack.getBoundingClientRect();
    if (stackRect.width <= 0 || stackRect.height <= 0) return;

    const fitted = refSize * Math.min(availW / stackRect.width, availH / stackRect.height);
    const safe = Math.min(1000, Math.max(10, Math.floor(fitted * 10) / 10));
    panel.style.setProperty('--kco-timer-font-size', `${safe}px`);
    setFontSizePx(safe);
  }, []);

  const countdownLen = timer.countdownText.length;
  const endTimeLen = timer.endTimeText.length;

  useLayoutEffect(() => {
    if (!visible) return;
    fitContent();
  }, [visible, width, height, countdownLen, endTimeLen, fitContent]);

  useEffect(() => {
    const body = bodyRef.current;
    if (!body || !visible) return;
    const observer = new ResizeObserver(() => fitContent());
    observer.observe(body);
    return () => observer.disconnect();
  }, [visible, fitContent]);

  const onResizePointerDown = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      e.preventDefault();
      e.stopPropagation();
      const handle = e.currentTarget;
      resizeActiveIdRef.current = e.pointerId;
      handle.setPointerCapture?.(e.pointerId);
      resizeStartRef.current = {
        x: e.clientX,
        y: e.clientY,
        w: width,
        h: height
      };
    },
    [height, width]
  );

  const onResizePointerMove = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      if (e.pointerId !== resizeActiveIdRef.current) return;
      e.preventDefault();
      const { x, y, w, h } = resizeStartRef.current;
      const dx = (e.clientX - x) / scale;
      const dy = (e.clientY - y) / scale;
      const diagSq = w * w + h * h;
      const projected = 1 + (dx * w + dy * h) / diagSq;
      const minScale = Math.max(140 / w, 74 / h);
      const nextScale = Math.max(minScale, Math.min(4, projected));
      const nextW = Math.round(w * nextScale);
      const nextH = Math.round(h * nextScale);
      latestSizeRef.current = { w: nextW, h: nextH };
      onResizeChange(nextW, nextH);
    },
    [onResizeChange, scale]
  );

  const finishResize = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      if (e.pointerId !== resizeActiveIdRef.current) return;
      const handle = e.currentTarget;
      if (handle.hasPointerCapture?.(e.pointerId)) {
        handle.releasePointerCapture(e.pointerId);
      }
      resizeActiveIdRef.current = null;
      onResizeEnd(latestSizeRef.current.w, latestSizeRef.current.h);
    },
    [onResizeEnd]
  );

  if (!visible) return null;

  const panelStyle = {
    left: `${left}px`,
    top: `${top}px`,
    width: `${width}px`,
    height: `${height}px`,
    '--kco-timer-font-size': `${fontSizePx}px`
  } as CSSProperties;

  const classes = [
    'kco-panel',
    'kco-timer-panel',
    !frame ? 'is-no-frame' : '',
    clickThrough ? 'is-click-through' : ''
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div
      ref={panelRef}
      id="kco-panel-timer"
      className={classes}
      data-state={timer.runState}
      style={panelStyle}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
    >
      <div className="kco-drag-bar" {...dragHandlers}>
        <span className="kco-grip-dots" aria-hidden="true" />
        <span className="kco-drag-icon">
          <IconTimer size={11} />
        </span>
        <span className="kco-drag-title">TIMER</span>
        <span className="kco-timer-status-pill" aria-live="polite">{timer.statusLabel}</span>
      </div>
      <div className="kco-timer-body" ref={bodyRef}>
        <div className="kco-timer-stack" ref={stackRef}>
          <div className="kco-timer-digits">{timer.countdownText}</div>
          <div className="kco-timer-end">{timer.endTimeText}</div>
        </div>
      </div>
      <div
        className="kco-resize-se"
        title="縦横比維持リサイズ"
        onPointerDown={onResizePointerDown}
        onPointerMove={onResizePointerMove}
        onPointerUp={finishResize}
        onPointerCancel={finishResize}
        onLostPointerCapture={finishResize}
      />
    </div>
  );
});
