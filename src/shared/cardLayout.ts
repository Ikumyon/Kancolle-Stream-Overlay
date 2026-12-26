import type { CardConfig, CardId, CardRow, OverlaySettings } from './types.ts';

export type CardLayout = Pick<OverlaySettings, 'cards' | 'cardStacks'>;
export type CardLayoutUpdate = Pick<CardLayout, 'cards'> & Partial<Pick<CardLayout, 'cardStacks'>>;

export interface CardRotationEntry {
  key: string;
  cardId: CardId;
  pageKey?: string;
}

export function getListRotationPages(settings: OverlaySettings): string[] {
  if (settings.listDisplayMode !== 'rotation') return [];
  return settings.lists.map(item => item.id);
}

export function getCardRotationEntries(members: CardId[], listPages: string[]): CardRotationEntry[] {
  return members.flatMap<CardRotationEntry>(cardId => cardId === 'list' && listPages.length
    ? listPages.map(pageKey => ({ key: `list:${pageKey}`, cardId, pageKey }))
    : [{ key: cardId, cardId }]);
}

export interface CardDrop {
  row: CardRow;
  targetId?: CardId;
  placement?: 'left' | 'right' | 'merge';
  autoWidth?: number | null;
}

export function moveInfoCard(layout: CardLayout, id: CardId, drop: CardDrop): CardLayout {
  const { cards, cardStacks } = layout;
  const moved = cards.find(card => card.id === id);
  if (!moved) return layout;

  const sourceStack = cardStacks.find(stack => stack.members.includes(id));
  const targetStack = cardStacks.find(stack => stack.members[0] === drop.targetId);
  if (drop.placement === 'merge' && sourceStack && sourceStack === targetStack) return layout;
  if (id === drop.targetId && !sourceStack) return layout;

  const remaining = sourceStack?.members.filter(member => member !== id) ?? [];
  let nextCards = cards.filter(card => card.id !== id);
  let nextStacks = cardStacks;
  if (sourceStack) {
    nextStacks = remaining.length > 1
      ? cardStacks.map(stack => stack === sourceStack ? { ...stack, members: remaining } : stack)
      : cardStacks.filter(stack => stack !== sourceStack);
    if (sourceStack.members[0] === id) {
      const nextAnchor = cards.find(card => card.id === remaining[0]);
      if (nextAnchor) {
        const anchorIndex = cards.slice(0, cards.indexOf(moved)).filter(card => card !== nextAnchor).length;
        nextCards = nextCards.filter(card => card !== nextAnchor);
        nextCards.splice(anchorIndex, 0, { ...nextAnchor, flex: moved.flex });
      }
    }
  }

  const targetId = id === drop.targetId ? remaining[0] : drop.targetId;
  const target = nextCards.find(card => card.id === targetId);
  const updated: CardConfig = { ...moved, row: target?.row ?? drop.row };
  const targetIndex = target ? nextCards.indexOf(target) : -1;
  if (target && drop.placement === 'merge') {
    if (targetStack) {
      nextStacks = nextStacks.map(stack => stack.id === targetStack.id
        ? { ...stack, members: [...stack.members, id] }
        : stack);
    } else {
      nextStacks = [...nextStacks, {
        id: Array.from(globalThis.crypto.getRandomValues(new Uint32Array(4)), value => (
          value.toString(16).padStart(8, '0')
        )).join(''),
        members: [target.id, id],
        intervalSeconds: 4,
        effect: 'fade',
        autoWidth: drop.autoWidth ?? null
      }];
    }
    nextCards.splice(targetIndex + 1, 0, updated);
  } else if (targetIndex >= 0) {
    nextCards.splice(targetIndex + (drop.placement === 'right' ? 1 : 0), 0, updated);
  } else {
    // 空き行が途中にある場合も、新しい行は既存の行の下に追加する。
    if (drop.row > 0 && !targetId && !cards.some(card => card.row === drop.row)) {
      const rows = [...new Set(nextCards.map(card => card.row).filter(row => row > 0))].sort();
      nextCards = nextCards.map(card => card.row === 0 ? card : {
        ...card, row: (rows.indexOf(card.row) + 1) as CardRow
      });
      updated.row = (rows.length + 1) as CardRow;
    }
    nextCards.push(updated);
  }
  return { cards: nextCards, cardStacks: nextStacks };
}
