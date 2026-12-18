import { applyMagicWordsToList, incrementCumulativeProbTags, normalizeListChars, normalizeListInput } from './listParser.ts';
import type { ListPageData, OverlaySettings, ReaderGameEvent } from './types.ts';

export function applyReaderEventToSettings(
  prev: OverlaySettings,
  ev: ReaderGameEvent
): OverlaySettings {
  if (!prev.readerSyncEnabled) return prev;

  const mapKey = ev.mapLabel && ev.mapLabel !== '--' ? normalizeListInput(ev.mapLabel) : '';
  if (!mapKey) return prev;

  const nextLists = [...prev.lists];
  let targetIndex = nextLists.findIndex((item) => item.mapKey === mapKey);

  if (targetIndex < 0) {
    if (ev.kind !== 'sortieStart' || !prev.autoCreateMapList) {
      return prev;
    }
    const tpl = normalizeListInput(prev.newMapListTemplate);
    const initialList = tpl ? `${mapKey}:+0, ${tpl}` : `${mapKey}:+0`;
    const created: ListPageData = {
      id: `list_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      rawTitle: `[${mapKey}] 海域${mapKey}`,
      mapKey,
      title: `海域${mapKey}`,
      list: initialList,
      drops: []
    };
    nextLists.push(created);
    targetIndex = nextLists.length - 1;
  }

  const updateTargets = (fn: (page: ListPageData) => ListPageData) => {
    for (const [index, page] of nextLists.entries()) {
      if (page.mapKey === mapKey) nextLists[index] = fn(page);
    }
  };

  let nextActiveListId = prev.activeListId;

  if (ev.kind === 'sortieStart') {
    if (prev.listDisplayMode === 'sortie') {
      nextActiveListId = nextLists[targetIndex].id;
    }
    const words = [mapKey, '周回', '出撃', '周回数', '出撃数'];
    updateTargets((p) => ({
      ...p,
      list: incrementCumulativeProbTags(applyMagicWordsToList(p.list, words, { skipCumulative: true }))
    }));
  } else if (ev.kind === 'nodeReached') {
    updateTargets((page) => {
      const list = incrementCumulativeProbTags(page.list, ev);
      return list === page.list ? page : { ...page, list };
    });
  } else if (ev.kind === 'bossReached') {
    const words = ['ボス', 'ボス到達', '到達', 'BOSS'];
    updateTargets((p) => ({ ...p, list: applyMagicWordsToList(p.list, words) }));
  } else if (ev.kind === 'battleResult') {
    const words: string[] = [];
    if (ev.winRank === 'S' || ev.winRank === 'SS') {
      words.push('S', 'S勝利', 'S勝', 'S回数');
      if (ev.isBoss) words.push('ボスS', 'ボS', 'BS', 'ボスS勝利');
    } else if (ev.winRank === 'A') {
      words.push('A', 'A勝利', 'A勝');
      if (ev.isBoss) words.push('ボスA', 'ボA', 'BA', 'ボスA勝利');
    }
    const shipName = ev.dropShipName.trim();
    if (shipName) {
      words.push(shipName, normalizeListChars(shipName));
    }
    updateTargets((p) => ({
      ...p,
      list: applyMagicWordsToList(p.list, words),
      drops: shipName
        ? [...p.drops, { ship: shipName, at: ev.at }].slice(-500)
        : p.drops
    }));
  } else if (ev.kind === 'retreat') {
    const words = ['撤退', '道中撤退', '大破撤退', '撤退数'];
    updateTargets((p) => ({ ...p, list: applyMagicWordsToList(p.list, words) }));
  } else if (ev.kind === 'bucket') {
    const words = ['バケツ', '修復', '高速修復', '高速修復材'];
    updateTargets((p) => ({ ...p, list: applyMagicWordsToList(p.list, words) }));
  }

  return {
    ...prev,
    lists: nextLists,
    activeListId: nextActiveListId
  };
}
