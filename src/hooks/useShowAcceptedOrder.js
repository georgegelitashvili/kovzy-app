import { useEffect, useRef, useState } from "react";
import { clearShowAccepted, peekShowAccepted, subscribeShowAccepted } from "../utils/acceptedOrderRequests";

const MAX_PAGES = 20;

/**
 * Accepted list ("online" | "qr"): after an order is accepted elsewhere, find it
 * here and reveal it. Accepted orders are sorted oldest-updated first, so a just
 * accepted order is on the last page: step forward page by page until found.
 *
 * fetchSeq: bumped after every completed fetch; lastFetchAt: ref with the time
 * that fetch was started.
 * Only data fetched after the accept counts (older data can't have the order).
 */
export default function useShowAcceptedOrder({ kind, orders, fetchSeq, lastFetchAt, isLastPage, goToNextPage, revealOrder }) {
  const [tick, setTick] = useState(0);
  const pagesTried = useRef(0);
  const activeReq = useRef(null);

  useEffect(() => subscribeShowAccepted(() => setTick((n) => n + 1)), []);

  useEffect(() => {
    const req = peekShowAccepted();
    if (!req || req.kind !== kind) return;
    if (activeReq.current !== req) {
      activeReq.current = req;
      pagesTried.current = 0;
    }
    if (!lastFetchAt.current || lastFetchAt.current < req.at) return; // wait for fresh data

    const found = (orders || []).some((o) => String(o.id) === String(req.orderId));
    if (found) {
      clearShowAccepted(req);
      revealOrder({ orderId: req.orderId });
    } else if (!isLastPage && pagesTried.current < MAX_PAGES) {
      pagesTried.current += 1;
      goToNextPage();
    } else {
      // Not in the list (e.g. already finished): stop looking.
      clearShowAccepted(req);
    }
  }, [tick, fetchSeq, orders, kind, isLastPage, goToNextPage, revealOrder, lastFetchAt]);
}
