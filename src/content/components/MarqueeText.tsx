import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import type { ScrollMode } from '../../shared/types.ts';

interface MarqueeTextProps {
  text: string;
  mode: ScrollMode;
  scrollSpeed: number;
}

export function MarqueeText({ text, mode, scrollSpeed }: MarqueeTextProps) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const measureRef = useRef<HTMLSpanElement>(null);
  const [isOverflow, setIsOverflow] = useState(false);

  const checkOverflow = useCallback(() => {
    const vp = viewportRef.current;
    const ms = measureRef.current;
    if (!vp || !ms || !text) {
      setIsOverflow(false);
      return;
    }
    setIsOverflow(ms.scrollWidth > vp.clientWidth + 1);
  }, [text]);

  useEffect(() => {
    checkOverflow();
    const vp = viewportRef.current;
    if (!vp) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const observer = new ResizeObserver(() => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(checkOverflow, 150);
    });
    observer.observe(vp);
    return () => {
      if (timer) clearTimeout(timer);
      observer.disconnect();
    };
  }, [checkOverflow]);

  const factor =
    scrollSpeed <= 50
      ? 10 - (scrollSpeed - 1) * (9 / 49)
      : 1 - (scrollSpeed - 50) * (0.9 / 50);

  const durationSec =
    mode === 'circular'
      ? Math.max(5, text.length * 0.4 + 2) * factor
      : 15 * factor;

  const style = {
    '--kco-marquee-duration': `${durationSec.toFixed(2)}s`
  } as CSSProperties;

  return (
    <div className="kco-scroll-viewport" ref={viewportRef} title={text}>
      {/* 非表示/計測用の通常表示スパン（非オーバーフロー時はそのまま表示） */}
      {!isOverflow || !text ? (
        <span className="kco-scroll-text" ref={measureRef}>
          {text || ' '}
        </span>
      ) : mode === 'circular' ? (
        <>
          <span
            ref={measureRef}
            className="kco-scroll-text"
            aria-hidden="true"
            style={{ position: 'absolute', visibility: 'hidden', pointerEvents: 'none' }}
          >
            {text}
          </span>
          <div className="kco-circular-wrap" style={style}>
            <span className="kco-circular-item">{text}</span>
            <span className="kco-circular-item" aria-hidden="true">{text}</span>
          </div>
        </>
      ) : (
        <>
          <span
            ref={measureRef}
            className="kco-scroll-text"
            aria-hidden="true"
            style={{ position: 'absolute', visibility: 'hidden', pointerEvents: 'none' }}
          >
            {text}
          </span>
          <span className="kco-scroll-text is-marquee" style={style}>
            {text}
          </span>
        </>
      )}
    </div>
  );
}
