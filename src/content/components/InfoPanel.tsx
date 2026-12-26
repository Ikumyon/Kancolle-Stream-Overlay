import {
  Fragment,
  memo,
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type WheelEvent as ReactWheelEvent
} from 'react';
import {
  IconAutoWidth,
  IconCheck,
  IconControl,
  IconGrip,
  IconMusic
} from '../../shared/Icons.tsx';
import { parseListItems } from '../../shared/listParser.ts';
import {
  getCardRotationEntries, getListRotationPages, moveInfoCard,
  type CardDrop, type CardLayoutUpdate, type CardRotationEntry
} from '../../shared/cardLayout.ts';
import { CARD_LABELS } from '../../shared/settings.ts';
import type {
  CardConfig,
  CardId,
  CardRow,
  CardStackEffect,
  OverlaySettings,
  PageState
} from '../../shared/types.ts';
import { usePointerDrag } from '../hooks/usePointerDrag.ts';
import { MarqueeText } from './MarqueeText.tsx';

interface InfoPanelProps {
  visible: boolean;
  frame: boolean;
  scale: number;
  left: number;
  top: number;
  width: number;
  isEditing: boolean;
  settings: OverlaySettings;
  pageState: PageState;
  bgmText: string;
  senkaText: string;
  onToggleEdit: () => void;
  onToggleSnap: () => void;
  onUpdateCards: (layout: CardLayoutUpdate) => void;
  onUpdateList: (pageKey: string, itemIndex: number) => void;
  onPositionMove: (left: number, top: number) => void;
  onPositionEnd: (left: number, top: number) => void;
  onResizeChange: (width: number) => void;
  onResizeEnd: (width: number) => void;
}

const DIFF_TEXT: Record<string, string> = {
  kou: '甲',
  otsu: '乙',
  hei: '丙',
  tei: '丁'
};

const STATUS_TEXT: Record<string, string> = {
  gimmick: 'ギミック',
  chip: '削り',
  last: 'ラスダン',
  farm: '掘り'
};

const GAUGE_TEXT: Record<string, string> = {
  combat: '戦力',
  transport: '輸送'
};

function CardRotation({ entries, intervalSeconds, effect, running, forcedKey, onCurrentChange, renderCard }: {
  entries: CardRotationEntry[];
  intervalSeconds: number;
  effect: CardStackEffect;
  running: boolean;
  forcedKey?: string;
  onCurrentChange?: (entry: CardRotationEntry) => void;
  renderCard: (id: CardId, pageKey?: string) => ReactNode;
}) {
  const [rotation, setRotation] = useState<{ current: string; previous?: string }>({
    current: forcedKey ?? entries[0].key
  });
  const entryRef = useRef(entries);
  entryRef.current = entries;
  const findCurrent = (choices: CardRotationEntry[], key: string) => choices.find(entry => entry.key === key)
    ?? (key.startsWith('list:') ? choices.find(entry => entry.cardId === 'list') : undefined)
    ?? choices[0];
  const current = findCurrent(entries, forcedKey ?? rotation.current);
  const previous = entries.find(entry => entry.key === rotation.previous && entry.key !== current.key);
  const rotates = !forcedKey && entries.length > 1;

  useEffect(() => {
    if (!forcedKey) return;
    setRotation((state) => (
      state.current === forcedKey ? state : { current: forcedKey, previous: state.current }
    ));
  }, [forcedKey]);

  useEffect(() => {
    onCurrentChange?.(current);
  }, [current.key, onCurrentChange]);

  useEffect(() => {
    if (!running || !rotates) return;
    const timer = window.setInterval(() => {
      const choices = entryRef.current;
      setRotation((state) => {
        const entry = findCurrent(choices, state.current);
        const index = choices.indexOf(entry);
        return { current: choices[(index + 1) % choices.length].key, previous: entry.key };
      });
    }, intervalSeconds * 1000);
    return () => window.clearInterval(timer);
  }, [running, rotates, intervalSeconds]);

  const renderLayer = (entry: CardRotationEntry, outgoing: boolean) => (
    <div
      key={entry.key}
      className={`kco-stack-layer kco-stack-layer-${entry.cardId}${outgoing ? ' is-outgoing' : previous ? ' is-incoming' : ''}`}
      aria-hidden={outgoing || !running}
      inert={outgoing || !running}
      onAnimationEnd={outgoing || !previous ? undefined : (event) => {
        if (event.target !== event.currentTarget) return;
        setRotation(state => state === rotation ? { current: state.current } : state);
      }}
    >
      {renderCard(entry.cardId, entry.pageKey)}
    </div>
  );

  return (
    <div className={`kco-stack-content effect-${effect}`}>
      {effect !== 'none' && previous ? renderLayer(previous, true) : null}
      {renderLayer(current, false)}
      {effect === 'split-flap' && previous ? (
        <Fragment key={`${previous.key}:${current.key}`}>
          <div className={`kco-stack-layer kco-stack-layer-${previous.cardId} kco-stack-flap is-top`} aria-hidden="true" inert>
            {renderCard(previous.cardId, previous.pageKey)}
          </div>
          <div className={`kco-stack-layer kco-stack-layer-${current.cardId} kco-stack-flap is-bottom`} aria-hidden="true" inert>
            {renderCard(current.cardId, current.pageKey)}
          </div>
        </Fragment>
      ) : null}
    </div>
  );
}

interface SnapCandidate {
  x: number;
  label: string;
  kind: 'align' | 'ratio' | 'auto';
}

export const InfoPanel = memo(function InfoPanel({
  visible,
  frame,
  scale,
  left,
  top,
  width,
  isEditing,
  settings,
  pageState,
  bgmText,
  senkaText,
  onToggleEdit,
  onToggleSnap,
  onUpdateCards,
  onUpdateList,
  onPositionMove,
  onPositionEnd,
  onResizeChange,
  onResizeEnd
}: InfoPanelProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const newRowRef = useRef<HTMLDivElement>(null);
  const snapGuideRef = useRef<HTMLDivElement>(null);
  const snapBadgeRef = useRef<HTMLSpanElement>(null);
  const ghostRef = useRef<HTMLDivElement>(null);

  const [ghostLabel, setGhostLabel] = useState<string | null>(null);

  const dragHandlers = usePointerDrag({
    panelRef,
    scale,
    left,
    top,
    onMove: onPositionMove,
    onEnd: onPositionEnd
  });

  // 横リサイズ制御
  const resizeIdRef = useRef<number | null>(null);
  const resizeStartRef = useRef({ x: 0, w: width });
  const latestWidthRef = useRef(width);
  latestWidthRef.current = width;

  const onResizePointerDown = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      e.preventDefault();
      e.stopPropagation();
      resizeIdRef.current = e.pointerId;
      e.currentTarget.setPointerCapture?.(e.pointerId);
      resizeStartRef.current = { x: e.clientX, w: width };
    },
    [width]
  );

  const onResizePointerMove = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      if (e.pointerId !== resizeIdRef.current) return;
      e.preventDefault();
      const dx = (e.clientX - resizeStartRef.current.x) / scale;
      const nextW = Math.round(Math.max(250, resizeStartRef.current.w + dx));
      latestWidthRef.current = nextW;
      onResizeChange(nextW);
    },
    [onResizeChange, scale]
  );

  const finishResize = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      if (e.pointerId !== resizeIdRef.current) return;
      if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
      resizeIdRef.current = null;
      onResizeEnd(latestWidthRef.current);
    },
    [onResizeEnd]
  );

  // リスト横スワイプ
  const listSwipeRef = useRef({
    pointerId: null as number | null,
    startX: 0,
    startScrollLeft: 0,
    moved: false,
    suppressClick: false
  });

  const [confirmDeleteKey, setConfirmDeleteKey] = useState<string | null>(null);

  useEffect(() => {
    if (!confirmDeleteKey) return;
    const id = setTimeout(() => setConfirmDeleteKey(null), 2500);
    return () => clearTimeout(id);
  }, [confirmDeleteKey]);

  useEffect(() => {
    if (!isEditing) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onToggleEdit();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [isEditing, onToggleEdit]);

  const onListPointerDown = useCallback((e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'mouse' || e.button !== 0) return;
    const scroller = e.currentTarget;
    if (scroller.scrollWidth <= scroller.clientWidth) return;
    listSwipeRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startScrollLeft: scroller.scrollLeft,
      moved: false,
      suppressClick: false
    };
  }, []);

  const onListPointerMove = useCallback((e: ReactPointerEvent<HTMLDivElement>) => {
    const st = listSwipeRef.current;
    if (e.pointerId !== st.pointerId) return;
    const dx = e.clientX - st.startX;
    if (!st.moved && Math.abs(dx) < 6) return;
    const scroller = e.currentTarget;
    if (!st.moved) {
      st.moved = true;
      scroller.setPointerCapture?.(e.pointerId);
      scroller.classList.add('is-dragging');
    }
    scroller.scrollLeft = st.startScrollLeft - dx;
  }, []);

  const onListPointerEnd = useCallback((e: ReactPointerEvent<HTMLDivElement>) => {
    const st = listSwipeRef.current;
    if (e.pointerId !== st.pointerId) return;
    const scroller = e.currentTarget;
    scroller.classList.remove('is-dragging');
    if (scroller.hasPointerCapture?.(e.pointerId)) {
      scroller.releasePointerCapture(e.pointerId);
    }
    if (st.moved) {
      st.suppressClick = true;
      setTimeout(() => {
        listSwipeRef.current.suppressClick = false;
      }, 60);
    }
    st.pointerId = null;
    st.moved = false;
  }, []);

  const onListWheel = useCallback((e: ReactWheelEvent<HTMLDivElement>) => {
    const scroller = e.currentTarget;
    if (scroller.scrollWidth <= scroller.clientWidth) return;
    const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    if (!delta) return;
    scroller.scrollLeft += delta;
    e.preventDefault();
  }, []);

  // カード間スプリッター（境界ドラッグ幅調整＋スナップ）
  const splitterLastTapRef = useRef<Record<string, number>>({});
  const startSplitterDrag = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>, leftCfg: CardConfig, rightCfg: CardConfig) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      e.preventDefault();
      e.stopPropagation();

      const splitter = e.currentTarget;
      const rowEl = splitter.closest('.kco-info-row') as HTMLElement | null;
      const bodyEl = bodyRef.current;
      if (!rowEl || !bodyEl) return;

      const leftEl = rowEl.querySelector(`[data-card-id="${leftCfg.id}"]`) as HTMLElement | null;
      const rightEl = rowEl.querySelector(`[data-card-id="${rightCfg.id}"]`) as HTMLElement | null;
      if (!leftEl || !rightEl) return;

      const pointerId = e.pointerId;
      splitter.setPointerCapture?.(pointerId);
      splitter.classList.add('is-active');

      const bodyRect = bodyEl.getBoundingClientRect();
      const leftRect = leftEl.getBoundingClientRect();
      const rightRect = rightEl.getBoundingClientRect();
      const rowRect = rowEl.getBoundingClientRect();

      const startX = e.clientX;
      const startLeftW = leftRect.width;
      const startRightW = rightRect.width;
      const startSplitX = (leftRect.right + rightRect.left) / 2 - bodyRect.left;

      const rowCards = Array.from(rowEl.querySelectorAll('.kco-card')) as HTMLElement[];
      let flexSum = 0;
      let flexWidthSum = 0;
      rowCards.forEach((el) => {
        const cfg = settings.cards.find((c) => c.id === el.dataset.cardId);
        if (cfg && typeof cfg.flex === 'number') {
          flexSum += cfg.flex;
          flexWidthSum += el.getBoundingClientRect().width;
        }
      });
      const pxPerFlex = flexSum > 0 && flexWidthSum > 0 ? flexWidthSum / flexSum : 120;
      const leftFlexStart = typeof leftCfg.flex === 'number' ? leftCfg.flex : startLeftW / pxPerFlex;
      const rightFlexStart = typeof rightCfg.flex === 'number' ? rightCfg.flex : startRightW / pxPerFlex;
      const totalPairFlex = Math.max(0.4, leftFlexStart + rightFlexStart);

      const snapCandidates: SnapCandidate[] = [];
      bodyEl.querySelectorAll('.kco-info-row').forEach((otherRow) => {
        if (otherRow === rowEl) return;
        const cards = Array.from(otherRow.querySelectorAll('.kco-card'));
        for (let i = 0; i < cards.length - 1; i++) {
          const r1 = cards[i].getBoundingClientRect();
          const r2 = cards[i + 1].getBoundingClientRect();
          snapCandidates.push({
            x: (r1.right + r2.left) / 2 - bodyRect.left,
            label: '他行揃え',
            kind: 'align'
          });
        }
      });

      [0.25, 0.333, 0.5, 0.667, 0.75].forEach((p) => {
        snapCandidates.push({
          x: rowRect.left - bodyRect.left + rowRect.width * p,
          label: `${Math.round(p * 100)}%`,
          kind: 'ratio'
        });
      });

      const savedFlex = leftEl.style.flex;
      leftEl.style.flex = '0 0 auto';
      const autoLeftW = leftEl.getBoundingClientRect().width;
      leftEl.style.flex = savedFlex;
      const minW = 64 * scale;
      if (autoLeftW >= minW && autoLeftW <= startLeftW + startRightW - minW) {
        snapCandidates.push({
          x: leftRect.left - bodyRect.left + autoLeftW + 3 * scale,
          label: 'AUTO幅',
          kind: 'auto'
        });
      }

      let moved = false;
      let nextLeftFlex = leftFlexStart;
      let nextRightFlex = rightFlexStart;
      let activeSnap: SnapCandidate | null = null;

      const hideGuide = () => {
        if (snapGuideRef.current) snapGuideRef.current.style.display = 'none';
      };

      const showGuide = (x: number, label: string) => {
        if (!snapGuideRef.current || !snapBadgeRef.current) return;
        snapGuideRef.current.style.display = 'block';
        snapGuideRef.current.style.left = `${x / scale}px`;
        snapBadgeRef.current.textContent = label;
      };

      const onMove = (ev: PointerEvent) => {
        if (ev.pointerId !== pointerId) return;
        const rawDx = ev.clientX - startX;
        if (Math.abs(rawDx) >= 4) moved = true;

        const minDx = minW - startLeftW;
        const maxDx = startRightW - minW;
        let clampedDx = Math.max(minDx, Math.min(maxDx, rawDx));

        const rawSplitX = startSplitX + clampedDx;
        let best: SnapCandidate | null = null;
        if (settings.snapEnabled) {
          let bestDist = 8.5 * scale;
          for (const cand of snapCandidates) {
            const candDx = cand.x - startSplitX;
            if (candDx < minDx || candDx > maxDx) continue;
            const dist = Math.abs(cand.x - rawSplitX);
            if (dist < bestDist) {
              bestDist = dist;
              best = cand;
            }
          }
        }

        if (best) {
          activeSnap = best;
          clampedDx = best.x - startSplitX;
          showGuide(best.x, best.label);
        } else {
          activeSnap = null;
          hideGuide();
        }

        const newLeftW = startLeftW + clampedDx;
        const newRightW = startRightW - clampedDx;
        const pairW = Math.max(1, startLeftW + startRightW);

        nextLeftFlex = Math.max(0.2, Math.round(totalPairFlex * (newLeftW / pairW) * 100) / 100);
        nextRightFlex = Math.max(0.2, Math.round(totalPairFlex * (newRightW / pairW) * 100) / 100);

        leftEl.style.flex = `${nextLeftFlex} 1 0`;
        rightEl.style.flex = `${nextRightFlex} 1 0`;
      };

      const onEnd = (ev: PointerEvent) => {
        if (ev.pointerId !== pointerId) return;
        window.removeEventListener('pointermove', onMove, true);
        window.removeEventListener('pointerup', onEnd, true);
        window.removeEventListener('pointercancel', onEnd, true);
        splitter.classList.remove('is-active');
        if (splitter.hasPointerCapture?.(pointerId)) splitter.releasePointerCapture(pointerId);
        hideGuide();

        const key = `${leftCfg.id}:${rightCfg.id}`;
        if (!moved) {
          const now = Date.now();
          const prev = splitterLastTapRef.current[key] || 0;
          if (now - prev <= 300) {
            splitterLastTapRef.current[key] = 0;
            const isAutoKind = (id: CardId) => id === 'map' || id === 'senka';
            const updated = settings.cards.map((c) => {
              if (c.id === leftCfg.id) return { ...c, flex: isAutoKind(c.id) ? null : 1 };
              if (c.id === rightCfg.id) return { ...c, flex: isAutoKind(c.id) ? null : 1 };
              return c;
            });
            onUpdateCards({ cards: updated });
            return;
          }
          splitterLastTapRef.current[key] = now;
          return;
        }

        const finalLeftFlex = activeSnap?.kind === 'auto' ? null : nextLeftFlex;
        const updated = settings.cards.map((c) => {
          if (c.id === leftCfg.id) return { ...c, flex: finalLeftFlex };
          if (c.id === rightCfg.id) return { ...c, flex: nextRightFlex };
          return c;
        });
        onUpdateCards({ cards: updated });
      };

      window.addEventListener('pointermove', onMove, true);
      window.addEventListener('pointerup', onEnd, true);
      window.addEventListener('pointercancel', onEnd, true);
    },
    [onUpdateCards, scale, settings.cards, settings.snapEnabled]
  );

  // 編集時のカード並べ替え・行移動・スタック作成
  const cardDragCleanupRef = useRef<(() => void) | null>(null);
  useEffect(() => {
    return () => {
      cardDragCleanupRef.current?.();
    };
  }, [isEditing, visible]);

  const startCardPointerSequence = useCallback(
    (e: ReactPointerEvent<HTMLElement>, cardCfg: CardConfig) => {
      if (!isEditing) return;
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      if ((e.target as HTMLElement).closest('.kco-card-hide-btn, .kco-card-auto-btn')) return;

      cardDragCleanupRef.current?.();
      const cardEl = (e.currentTarget.closest('.kco-card') ?? e.currentTarget) as HTMLElement;
      const bodyEl = bodyRef.current;
      if (!bodyEl) return;

      const pointerId = e.pointerId;
      const startX = e.clientX;
      const startY = e.clientY;
      let lifted = false;
      let dropSpec: CardDrop | null = null;

      const clearMarkers = () => {
        cardEl.classList.remove('is-pressing', 'is-lifted');
        bodyEl.querySelectorAll('.kco-card').forEach((el) => {
          el.classList.remove('is-insert-before', 'is-insert-after', 'is-stack-target');
        });
        newRowRef.current?.classList.remove('is-drop-row');
        bodyEl.querySelectorAll('.kco-info-row').forEach((el) => {
          el.classList.remove('is-drop-row');
        });
      };

      const beginLift = (x: number, y: number) => {
        lifted = true;
        cardEl.classList.remove('is-pressing');
        cardEl.classList.add('is-lifted');
        setGhostLabel(CARD_LABELS[cardCfg.id]);
        requestAnimationFrame(() => {
          if (ghostRef.current) {
            ghostRef.current.style.left = `${x}px`;
            ghostRef.current.style.top = `${y}px`;
          }
        });

      };

      const evaluateDrop = (clientX: number, clientY: number) => {
        bodyEl.querySelectorAll('.kco-card').forEach((el) => {
          el.classList.remove('is-insert-before', 'is-insert-after', 'is-stack-target');
        });
        newRowRef.current?.classList.remove('is-drop-row');
        bodyEl.querySelectorAll('.kco-info-row').forEach((el) => {
          el.classList.remove('is-drop-row');
        });
        dropSpec = null;

        const newZone = newRowRef.current;
        if (newZone) {
          const nr = newZone.getBoundingClientRect();
          if (clientX >= nr.left && clientX <= nr.right && clientY >= nr.top && clientY <= nr.bottom) {
            newZone.classList.add('is-drop-row');
            const rNum = Number.parseInt(newZone.dataset.newRow || '1', 10) as CardRow;
            dropSpec = { row: rNum };
            return;
          }
        }

        const rowEls = Array.from(bodyEl.querySelectorAll('.kco-info-row')) as HTMLElement[];
        const hitRow = rowEls.find((r) => {
          const b = r.getBoundingClientRect();
          return (
            clientY >= b.top - 6 &&
            clientY <= b.bottom + 6 &&
            clientX >= b.left - 12 &&
            clientX <= b.right + 12
          );
        });
        if (!hitRow) return;

        hitRow.classList.add('is-drop-row');
        const targetRow = Number.parseInt(hitRow.dataset.rowNum || '1', 10) as CardRow;
        const siblings = Array.from(hitRow.querySelectorAll<HTMLElement>('.kco-card'));
        const atOrAfter = siblings.find((el) => clientX <= el.getBoundingClientRect().right);
        const target = atOrAfter ?? siblings.at(-1);
        if (!target) return;

        const bounds = target.getBoundingClientRect();
        const fraction = (clientX - bounds.left) / Math.max(1, bounds.width);
        const placement = fraction < 0.25 ? 'left' : fraction > 0.75 ? 'right' : 'merge';
        if (target === cardEl && (placement === 'merge' || !target.classList.contains('kco-card-stack'))) return;

        const targetId = target.dataset.cardId as CardId;
        const targetConfig = settings.cards.find((card) => card.id === targetId);
        target.classList.add(placement === 'merge' ? 'is-stack-target'
          : placement === 'left' ? 'is-insert-before' : 'is-insert-after');
        dropSpec = {
          row: targetRow,
          targetId,
          placement,
          autoWidth: targetConfig ? bounds.width / scale : null
        };
      };

      const cleanup = () => {
        window.removeEventListener('pointermove', onMove, true);
        window.removeEventListener('pointerup', onEnd, true);
        window.removeEventListener('pointercancel', onEnd, true);
        cardDragCleanupRef.current = null;
      };

      const onMove = (ev: PointerEvent) => {
        if (ev.pointerId !== pointerId) return;
        if (!lifted && Math.hypot(ev.clientX - startX, ev.clientY - startY) < 5) return;
        if (!lifted) beginLift(ev.clientX, ev.clientY);
        ev.preventDefault();
        if (ghostRef.current) {
          ghostRef.current.style.left = `${ev.clientX}px`;
          ghostRef.current.style.top = `${ev.clientY}px`;
        }
        evaluateDrop(ev.clientX, ev.clientY);
      };

      const onEnd = (ev: PointerEvent) => {
        if (ev.pointerId !== pointerId) return;
        if (lifted && ev.type === 'pointerup') evaluateDrop(ev.clientX, ev.clientY);
        cleanup();
        clearMarkers();

        if (lifted) {
          cardEl.dataset.suppressClick = '1';
          setTimeout(() => {
            delete cardEl.dataset.suppressClick;
          }, 80);
          setGhostLabel(null);
          if (dropSpec && ev.type === 'pointerup') {
            const next = moveInfoCard(settings, cardCfg.id, dropSpec);
            if (next !== settings) onUpdateCards(next);
          }
        }
      };

      cardDragCleanupRef.current = () => {
        cleanup();
        clearMarkers();
        setGhostLabel(null);
      };

      window.addEventListener('pointermove', onMove, true);
      window.addEventListener('pointerup', onEnd, true);
      window.addEventListener('pointercancel', onEnd, true);

    },
    [isEditing, onUpdateCards, scale, settings]
  );

  const toggleCardAutoWidth = useCallback(
    (cardCfg: CardConfig, rowNum: CardRow) => {
      const isAuto = cardCfg.flex === null;
      if (!isAuto) {
        onUpdateCards({ cards: settings.cards.map((c) => (c.id === cardCfg.id ? { ...c, flex: null } : c)) });
        return;
      }

      const bodyEl = bodyRef.current;
      const rowEl = bodyEl?.querySelector(`[data-row-num="${rowNum}"]`) as HTMLElement | null;
      const cardEl = rowEl?.querySelector(`[data-card-id="${cardCfg.id}"]`) as HTMLElement | null;
      const curW = cardEl ? cardEl.getBoundingClientRect().width : 140;

      let flexSum = 0;
      let flexW = 0;
      if (rowEl) {
        rowEl.querySelectorAll('.kco-card').forEach((el) => {
          const id = (el as HTMLElement).dataset.cardId;
          const cfg = settings.cards.find((c) => c.id === id);
          if (cfg && typeof cfg.flex === 'number') {
            flexSum += cfg.flex;
            flexW += el.getBoundingClientRect().width;
          }
        });
      }
      const pxPerFlex = flexSum > 0 && flexW > 0 ? flexW / flexSum : 140;
      const nextFlex = Math.max(0.25, Math.round((curW / pxPerFlex) * 100) / 100);
      onUpdateCards({ cards: settings.cards.map((c) => (c.id === cardCfg.id ? { ...c, flex: nextFlex } : c)) });
    },
    [onUpdateCards, settings.cards]
  );

  const activeList = settings.lists.find(item => item.id === settings.activeListId) ?? settings.lists[0] ?? null;
  const [displayedListId, setDisplayedListId] = useState<string | null>(activeList?.id ?? null);
  useEffect(() => {
    if (settings.listDisplayMode === 'sortie') {
      setDisplayedListId(activeList?.id ?? null);
    } else if (!displayedListId || !settings.lists.some(item => item.id === displayedListId)) {
      setDisplayedListId(activeList?.id ?? null);
    }
  }, [settings.listDisplayMode, activeList?.id, settings.lists, displayedListId]);

  if (!visible) return null;

  const mapLabel = pageState.mapMajor
    ? `${pageState.isEvent ? 'E' : ''}${pageState.mapMajor}${pageState.mapMinor ? `-${pageState.mapMinor}` : ''}`
    : '';
  const diffLabel = DIFF_TEXT[pageState.diff] || '';
  const gaugeTypeText = GAUGE_TEXT[pageState.gaugeType] || '';
  const gaugeLabel = gaugeTypeText
    ? `${gaugeTypeText}${pageState.mapSub}`
    : pageState.mapSub
      ? `ゲージ${pageState.mapSub}`
      : '';
  const statusLabel = STATUS_TEXT[pageState.status] || '';
  const mapVisible = Boolean(mapLabel || diffLabel || gaugeLabel || statusLabel);
  const isVisibleCard = (id: CardId) => isEditing || id !== 'map' || mapVisible;
  const stacksByAnchor = new Map(settings.cardStacks.map((stack) => [stack.members[0], stack]));
  const stackedMembers = new Set(settings.cardStacks.flatMap((stack) => stack.members.slice(1)));
  const activeRows = ([1, 2, 3] as CardRow[])
    .map((rowNum) => ({
      rowNum,
      cards: settings.cards.filter((card) => card.row === rowNum && !stackedMembers.has(card.id)
        && (stacksByAnchor.get(card.id)?.members ?? [card.id]).some(isVisibleCard))
    }))
    .filter((entry) => entry.cards.length > 0);

  const usedRows = new Set(settings.cards.map((c) => c.row).filter((r) => r > 0));
  const nextEmptyRow = ([1, 2, 3] as CardRow[]).find((r) => !usedRows.has(r)) ?? null;
  const visibleNewRowDrop = isEditing ? nextEmptyRow : null;
  const hiddenCards = settings.cards.filter((c) => c.row === 0);
  const displayedList = settings.lists.find(item => item.id === displayedListId) ?? activeList;
  const listRotationPages = getListRotationPages(settings);

  const renderCardBody = (id: CardId, listPageKey = displayedList?.id ?? '') => {
    switch (id) {
      case 'map': {
        const parts = [mapLabel, diffLabel, gaugeLabel, statusLabel].filter(Boolean);
        return (
          <>
            <b className="kco-cell-label">海域</b>
            <span className="kco-cell-content">{parts.length > 0 ? parts.join('　') : '—'}</span>
          </>
        );
      }
      case 'senka':
        return (
          <>
            <b className="kco-cell-label">戦果</b>
            <span className="kco-cell-content">{senkaText}</span>
          </>
        );
      case 'bgm':
        return (
          <>
            <b className="kco-cell-label">
              {!settings.bgmHeader || settings.bgmHeader === '♪' ? (
                <IconMusic size={15} />
              ) : (
                settings.bgmHeader
              )}
            </b>
            <MarqueeText
              text={bgmText}
              mode={settings.bgmScrollMode}
              scrollSpeed={settings.scrollSpeed}
            />
          </>
        );
      case 'text':
        return (
          <MarqueeText
            text={settings.freeText}
            mode={settings.freeTextScrollMode}
            scrollSpeed={settings.scrollSpeed}
          />
        );
      case 'list': {
        const targetPage = settings.lists.find(item => item.id === listPageKey) ?? displayedList;
        const list = targetPage?.list ?? '';
        const listTitle = targetPage?.title ?? '';
        const parsedList = parseListItems(list);
        return (
          <>
            <b className="kco-cell-label">{listTitle || 'リスト'}</b>
            <div
              className="kco-cell-content kco-list-scroller"
              onWheel={onListWheel}
              onPointerDown={onListPointerDown}
              onPointerMove={onListPointerMove}
              onPointerUp={onListPointerEnd}
              onPointerCancel={onListPointerEnd}
            >
              {parsedList.length === 0 ? (
                <span className="kco-cell-muted">項目なし</span>
              ) : (
                parsedList.map((item, idx) => {
                  const deleteKey = `${listPageKey}:${idx}`;
                  const isConfirming = !item.isCounter && confirmDeleteKey === deleteKey;
                  const cls = item.isCounter
                    ? item.sign === '+'
                      ? 'kco-list-tag is-up'
                      : 'kco-list-tag is-down'
                    : `kco-list-tag is-delete${isConfirming ? ' is-confirming' : ''}`;
                  return (
                    <button
                      key={`${item.raw}-${idx}`}
                      type="button"
                      className={cls}
                      title={
                        item.isCounter
                          ? item.sign === '+'
                            ? 'タップでカウントアップ'
                            : item.sign === '-'
                              ? 'タップでカウントダウン'
                              : '数値表示'
                          : isConfirming
                            ? 'もう一度タップして削除'
                            : 'タップで削除確認'
                      }
                      onClick={(ev) => {
                        ev.stopPropagation();
                        if (listSwipeRef.current.suppressClick) {
                          ev.preventDefault();
                          return;
                        }
                        if (!item.isCounter) {
                          if (!isConfirming) {
                            setConfirmDeleteKey(deleteKey);
                            return;
                          }
                          setConfirmDeleteKey(null);
                        }
                        onUpdateList(listPageKey, idx);
                      }}
                    >
                      {item.isCounter ? (
                        `${item.name} ${item.value}${item.limit !== null ? `/${item.limit}` : ''}`
                      ) : (
                        isConfirming ? `削除？ ${item.displayText}` : item.displayText
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </>
        );
      }
      case 'drop': {
        const drops = displayedList?.drops ?? [];
        const entries: string[] = [];
        if (settings.dropSortMode === 'count') {
          const countMap = new Map<string, number>();
          for (const d of drops) {
            countMap.set(d.ship, (countMap.get(d.ship) ?? 0) + 1);
          }
          const sorted = Array.from(countMap.entries())
            .sort((a, b) => b[1] - a[1])
            .slice(0, settings.dropRecentLimit);
          for (const [ship, count] of sorted) {
            entries.push(`${ship} ×${count}`);
          }
        } else {
          const recent = drops.slice(-settings.dropRecentLimit).reverse();
          for (const d of recent) {
            entries.push(d.ship);
          }
        }

        return (
          <>
            <b className="kco-cell-label">ドロップ</b>
            <div
              className="kco-cell-content kco-list-scroller"
              onWheel={onListWheel}
              onPointerDown={onListPointerDown}
              onPointerMove={onListPointerMove}
              onPointerUp={onListPointerEnd}
              onPointerCancel={onListPointerEnd}
            >
              {entries.length === 0 ? '記録なし' : entries.join('　')}
            </div>
          </>
        );
      }
    }
  };

  const panelClasses = [
    'kco-panel',
    'kco-info-panel',
    !frame ? 'is-no-frame' : '',
    isEditing ? 'is-editing' : ''
  ]
    .filter(Boolean)
    .join(' ');

  const rowCount = Math.max(1, activeRows.length + (visibleNewRowDrop ? 1 : 0));
  const panelHeight = 14 + rowCount * 38;

  return (
    <>
      <div
        ref={panelRef}
        id="kco-panel-info"
        className={panelClasses}
        style={{ left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${panelHeight}px` }}
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
        }}
      >
        <div className="kco-grip" {...dragHandlers} />

        <div className="kco-info-rows" ref={bodyRef}>
          {activeRows.length === 0 && !visibleNewRowDrop ? (
            <div className="kco-info-row kco-info-row-empty" data-row-num={1}>
              カードなし
            </div>
          ) : (
            activeRows.map(({ rowNum, cards }) => (
              <div key={rowNum} className="kco-info-row" data-row-num={rowNum}>
                {cards.map((cardCfg, idx) => {
                  const stack = stacksByAnchor.get(cardCfg.id);
                  const members = stack?.members ?? [cardCfg.id];
                  const cardLabel = members.map((id) => CARD_LABELS[id]).join('/');
                  const autoWidth = cardCfg.flex === null;
                  const widthHint = `${cardLabel}の幅：${autoWidth ? '自動（クリックで手動）' : '手動（クリックで自動）'}`;
                  const isSingleListWithItems = !stack && cardCfg.id === 'list' && settings.lists.length > 0;
                  const listPagesForCard = settings.listDisplayMode === 'rotation'
                    ? listRotationPages
                    : settings.lists.map(item => item.id);
                  const rotationEntries = stack || isSingleListWithItems
                    ? getCardRotationEntries(members.filter(isVisibleCard), listPagesForCard)
                    : null;
                  const forcedListKey = isSingleListWithItems && settings.listDisplayMode === 'sortie' && activeList
                    ? `list:${activeList.id}`
                    : undefined;
                  return (
                    <Fragment key={stack?.id ?? cardCfg.id}>
                      <div
                        className={`kco-card kco-cell kco-card-${cardCfg.id}${stack ? ' kco-card-stack' : ''}`}
                        data-card-id={cardCfg.id}
                        style={{
                          flex: cardCfg.flex === null ? (stack ? `0 0 ${stack.autoWidth ?? 140}px` : '0 0 auto') : `${cardCfg.flex} 1 0`
                        }}
                        onContextMenu={(e) => {
                          if (isEditing) e.preventDefault();
                        }}
                        onClickCapture={(e) => {
                          if ((e.currentTarget as HTMLElement).dataset.suppressClick === '1') {
                            e.preventDefault();
                            e.stopPropagation();
                            delete (e.currentTarget as HTMLElement).dataset.suppressClick;
                          }
                        }}
                        onPointerDown={(e) => startCardPointerSequence(e, cardCfg)}
                      >
                        {isSingleListWithItems && cardCfg.flex === null && settings.lists[0] ? (
                          <div className="kco-list-size" inert aria-hidden="true">{renderCardBody('list', settings.lists[0].id)}</div>
                        ) : null}
                        {rotationEntries ? (
                          <CardRotation
                            key={members.join(',')}
                            entries={rotationEntries}
                            intervalSeconds={stack?.intervalSeconds ?? settings.listRotationSeconds}
                            effect={stack?.effect ?? 'fade'}
                            running={!isEditing}
                            forcedKey={forcedListKey}
                            onCurrentChange={(entry) => {
                              if (entry.cardId === 'list' && entry.pageKey) {
                                setDisplayedListId(entry.pageKey);
                              }
                            }}
                            renderCard={renderCardBody}
                          />
                        ) : renderCardBody(cardCfg.id)}
                        {isEditing ? (
                          <div className="kco-card-editor">
                            <span className="kco-cell-content kco-grow" title={cardLabel}>
                              {cardLabel}
                            </span>
                            <button
                              type="button"
                              className={`kco-card-auto-btn${autoWidth ? ' is-auto' : ''}`}
                              title={widthHint}
                              aria-pressed={autoWidth}
                              aria-label={`${cardLabel}の幅を自動調整`}
                              onPointerDown={(e) => e.stopPropagation()}
                              onClick={(e) => {
                                e.stopPropagation();
                                toggleCardAutoWidth(cardCfg, rowNum);
                              }}
                            >
                              {autoWidth ? <IconAutoWidth size={15} /> : <IconControl size={15} />}
                            </button>
                            <button
                              type="button"
                              className="kco-card-hide-btn"
                              title={`${CARD_LABELS[cardCfg.id]}を非表示にする`}
                              aria-label={`${CARD_LABELS[cardCfg.id]}を非表示にする`}
                              onPointerDown={(e) => e.stopPropagation()}
                              onClick={(e) => {
                                e.stopPropagation();
                                onUpdateCards(moveInfoCard(settings, cardCfg.id, { row: 0 }));
                              }}
                            >
                              ×
                            </button>
                          </div>
                        ) : null}
                      </div>
                      {isEditing && idx < cards.length - 1 ? (
                        <div
                          className="kco-card-splitter"
                          title="左右ドラッグで幅調整 (ダブルタップでリセット)"
                          onPointerDown={(e) => startSplitterDrag(e, cardCfg, cards[idx + 1])}
                        />
                      ) : null}
                    </Fragment>
                  );
                })}
              </div>
            ))
          )}

          {visibleNewRowDrop && (
            <div ref={newRowRef} className="kco-new-row-drop" data-new-row={visibleNewRowDrop}>
              ＋ 新しい行
            </div>
          )}

          <div ref={snapGuideRef} className="kco-snap-guide" style={{ display: 'none' }}>
            <span ref={snapBadgeRef} className="kco-snap-badge" />
          </div>
        </div>

        <div
          className="kco-resize-x"
          title="横幅リサイズ"
          onPointerDown={onResizePointerDown}
          onPointerMove={onResizePointerMove}
          onPointerUp={finishResize}
          onPointerCancel={finishResize}
          onLostPointerCapture={finishResize}
        />

        {isEditing ? (
          <div className="kco-tray">
            <span>端で並べ替え・中央で重ねる</span>
            <button
              type="button"
              className="kco-btn is-on"
              aria-label="レイアウト編集を完了"
              onClick={onToggleEdit}
            >
              <IconCheck size={14} />
              <span>完了</span>
            </button>
            <button
              type="button"
              className={`kco-btn${settings.snapEnabled ? ' is-on' : ''}`}
              aria-pressed={settings.snapEnabled}
              onClick={onToggleSnap}
            >
              吸着 {settings.snapEnabled ? 'ON' : 'OFF'}
            </button>
            {hiddenCards.map((cfg) => (
              <button
                key={cfg.id}
                type="button"
                className="kco-btn"
                onPointerDown={(e) => startCardPointerSequence(e, cfg)}
                onClick={() => {
                  const fallbackRow =
                    activeRows.length > 0 ? activeRows[activeRows.length - 1].rowNum : 1;
                  onUpdateCards({
                    cards: settings.cards.map((c) =>
                      c.id === cfg.id ? { ...c, row: fallbackRow } : c
                    )
                  });
                }}
              >
                復帰 {CARD_LABELS[cfg.id]}
              </button>
            ))}
            {settings.cardStacks.flatMap((stack) =>
              stack.members.map((memberId) => {
                const memberCfg = settings.cards.find((c) => c.id === memberId);
                if (!memberCfg) return null;
                return (
                  <button
                    key={`sep-${memberId}`}
                    type="button"
                    className="kco-btn"
                    onPointerDown={(e) => startCardPointerSequence(e, memberCfg)}
                    onClick={() => {
                      const anchorRow = memberCfg.row || 1;
                      onUpdateCards(
                        moveInfoCard(settings, memberId, { row: anchorRow })
                      );
                    }}
                  >
                    分離 {CARD_LABELS[memberId]}
                  </button>
                );
              })
            )}
          </div>
        ) : null}
      </div>

      {ghostLabel ? (
        <div ref={ghostRef} className="kco-drag-ghost">
          <IconGrip size={13} />
          <span>{ghostLabel}</span>
        </div>
      ) : null}
    </>
  );
});
