import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Opening an order from the new-order popup: switch to the list screen, scroll
 * to the order (or to the first of several new orders), make sure its card is
 * expanded and outline it in green for a few seconds.
 *
 * listRef: FlatList ref. orders: rows in list order. numColumns: grid columns.
 * ensureOpen(id): expands a collapsed card. navigateToList(): shows this list.
 * Returns { highlightIds, revealOrder({ orderId, newIds }), onScrollToIndexFailed }.
 */
export default function useRevealOrder({ listRef, orders, numColumns, ensureOpen, navigateToList, highlightMs = 4000 }) {
  const [highlightIds, setHighlightIds] = useState([]);
  const ordersRef = useRef(orders);
  ordersRef.current = orders;
  const columnsRef = useRef(numColumns);
  columnsRef.current = numColumns;
  const ensureOpenRef = useRef(ensureOpen);
  ensureOpenRef.current = ensureOpen;
  const scrollTimer = useRef(null);
  const highlightTimer = useRef(null);
  const retryTimer = useRef(null);
  const retries = useRef(0);

  useEffect(() => () => {
    clearTimeout(scrollTimer.current);
    clearTimeout(highlightTimer.current);
    clearTimeout(retryTimer.current);
  }, []);

  const scrollTo = useCallback((target) => {
    const list = ordersRef.current || [];
    const wanted = new Set(
      (target.orderId != null ? [target.orderId] : target.newIds || []).map(String)
    );
    const index = list.findIndex((o) => wanted.has(String(o.id)));
    if (index < 0) {
      // Already accepted/rejected elsewhere, or not loaded yet: show the top of the list.
      listRef.current?.scrollToOffset?.({ offset: 0, animated: true });
      return;
    }
    const ids = list.filter((o) => wanted.has(String(o.id))).map((o) => o.id);
    ids.forEach((id) => ensureOpenRef.current?.(id));
    setHighlightIds(ids);
    clearTimeout(highlightTimer.current);
    highlightTimer.current = setTimeout(() => setHighlightIds([]), highlightMs);
    retries.current = 0;
    listRef.current?.scrollToIndex?.({
      index: Math.floor(index / Math.max(1, columnsRef.current || 1)),
      animated: true,
      viewPosition: 0,
    });
  }, [listRef, highlightMs]);

  const revealOrder = useCallback((target = {}) => {
    navigateToList?.();
    // Let the drawer/tab switch finish before scrolling.
    clearTimeout(scrollTimer.current);
    scrollTimer.current = setTimeout(() => scrollTo(target), 400);
  }, [navigateToList, scrollTo]);

  // Cards have different heights, so a far row may not be measured yet:
  // jump near it first, then scroll to it exactly.
  const onScrollToIndexFailed = useCallback(({ index, averageItemLength }) => {
    if (retries.current >= 3) return;
    retries.current += 1;
    listRef.current?.scrollToOffset?.({ offset: Math.max(0, index * (averageItemLength || 400)), animated: false });
    clearTimeout(retryTimer.current);
    retryTimer.current = setTimeout(() => {
      listRef.current?.scrollToIndex?.({ index, animated: true, viewPosition: 0 });
    }, 250);
  }, [listRef]);

  return { highlightIds, revealOrder, onScrollToIndexFailed };
}
