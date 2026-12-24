import {
  memo,
  useCallback,
  useRef,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent
} from 'react';
import { CloudKindIcon, IconTimer } from '../../shared/Icons.tsx';
import { getCloudTimerParts } from '../../shared/timerLogic.ts';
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

const BASE_WIDTH = 232;
const BASE_HEIGHT = 94;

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
      const minScale = Math.max(150 / w, 61 / h);
      const nextScale = Math.max(minScale, Math.min(3.5, projected));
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

  const contentScale = Math.min(width / BASE_WIDTH, height / BASE_HEIGHT);
  const kindKey = timer.selectedCloudTimer
    ? getCloudTimerParts(timer.selectedCloudTimer).kindKey
    : undefined;
  const panelStyle = {
    left: `${left}px`,
    top: `${top}px`,
    width: `${width}px`,
    height: `${height}px`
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
      data-kind={kindKey}
      style={panelStyle}
      {...dragHandlers}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
    >
      <div
        className="kco-timer-scale-wrap"
        style={{
          width: `${BASE_WIDTH}px`,
          height: `${BASE_HEIGHT}px`,
          transform: `scale(${contentScale})`
        }}
      >
        <div className="kco-grip" aria-hidden="true" />
        <div className="kco-timer-main">
          <div className="kco-timer-head">
            <div className="kco-timer-status-wrap">
              {kindKey ? (
                <CloudKindIcon kind={kindKey} size={13} className="kco-timer-icon" />
              ) : (
                <IconTimer size={14} className="kco-timer-icon" />
              )}
              <span className="kco-timer-status" aria-live="polite">
                {timer.statusLabel}
              </span>
            </div>
            <div className="kco-timer-end">{timer.endTimeText}</div>
          </div>
          <div className="kco-timer-digits">{timer.countdownText}</div>
          <div className="kco-timer-track" aria-hidden="true">
            <div
              className="kco-timer-progress"
              style={{ width: `${Math.max(0, Math.min(100, timer.progress))}%` }}
            />
          </div>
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
