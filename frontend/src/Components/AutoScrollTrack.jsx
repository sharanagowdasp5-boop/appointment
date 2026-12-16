import { useEffect, useMemo, useRef, useState } from "react";

function usePrefersReducedMotion() {
  const [reduced, setReduced] = useState(() => (
    typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia("(prefers-reduced-motion: reduce)").matches
      : false
  ));

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return undefined;
    const mediaQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(mediaQuery.matches);
    update();
    if (typeof mediaQuery.addEventListener === "function") {
      mediaQuery.addEventListener("change", update);
      return () => mediaQuery.removeEventListener("change", update);
    }
    mediaQuery.addListener(update);
    return () => mediaQuery.removeListener(update);
  }, []);

  return reduced;
}

export default function AutoScrollTrack({
  items,
  renderItem,
  getKey,
  ariaLabel,
  speed = 36,
  className = "",
  trackClassName = "",
}) {
  const prefersReducedMotion = usePrefersReducedMotion();
  const scrollerRef = useRef(null);
  const virtualScrollRef = useRef(0);
  const pausedStateRef = useRef({
    hovered: false,
    focused: false,
    touching: false,
    dragging: false,
  });
  const dragSessionRef = useRef(null);
  const suppressClickRef = useRef(false);
  const resumeTimerRef = useRef(null);
  const [isPaused, setIsPaused] = useState(false);

  const { halfCount, repeatedItems } = useMemo(() => {
    if (!items.length) return { halfCount: 0, repeatedItems: [] };
    if (prefersReducedMotion) return { halfCount: items.length, repeatedItems: items };
    const repeatFactor = Math.max(1, Math.ceil(5 / items.length));
    const singleHalf = Array.from({ length: repeatFactor }, () => items).flat();
    return {
      halfCount: singleHalf.length,
      repeatedItems: [...singleHalf, ...singleHalf],
    };
  }, [items, prefersReducedMotion]);

  const syncVirtualScroll = () => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    const halfWidth = scroller.scrollWidth / 2;
    let current = scroller.scrollLeft;
    if (!prefersReducedMotion && halfWidth > 0) {
      if (current >= halfWidth) {
        current %= halfWidth;
        scroller.scrollLeft = current;
      } else if (current < 0) {
        current = halfWidth + (current % halfWidth);
        scroller.scrollLeft = current;
      }
    }
    virtualScrollRef.current = current;
  };

  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller || prefersReducedMotion || repeatedItems.length === 0) return undefined;

    let frameId = 0;
    let lastTimestamp = 0;

    const tick = (timestamp) => {
      if (!lastTimestamp) lastTimestamp = timestamp;
      const dt = Math.min(timestamp - lastTimestamp, 48);
      lastTimestamp = timestamp;

      const { hovered, focused, touching, dragging } = pausedStateRef.current;
      const halfWidth = scroller.scrollWidth / 2;

      if (!hovered && !focused && !touching && !dragging && halfWidth > scroller.clientWidth) {
        virtualScrollRef.current += (dt * speed) / 1000;
        if (virtualScrollRef.current >= halfWidth) {
          virtualScrollRef.current -= halfWidth;
        }
        scroller.scrollLeft = virtualScrollRef.current;
      }

      frameId = window.requestAnimationFrame(tick);
    };

    frameId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(frameId);
    };
  }, [prefersReducedMotion, repeatedItems.length, speed]);

  useEffect(() => () => {
    if (resumeTimerRef.current) window.clearTimeout(resumeTimerRef.current);
  }, []);

  const scheduleResume = (field, delayMs = 1100) => {
    if (resumeTimerRef.current) window.clearTimeout(resumeTimerRef.current);
    resumeTimerRef.current = window.setTimeout(() => {
      syncVirtualScroll();
      pausedStateRef.current[field] = false;
      const state = pausedStateRef.current;
      setIsPaused(state.hovered || state.focused || state.touching || state.dragging);
    }, delayMs);
  };

  const setPauseFlag = (field, active) => {
    pausedStateRef.current[field] = active;
    if (!active) syncVirtualScroll();
    const state = pausedStateRef.current;
    setIsPaused(state.hovered || state.focused || state.touching || state.dragging);
  };

  const handleTouchStart = () => {
    if (resumeTimerRef.current) window.clearTimeout(resumeTimerRef.current);
    setPauseFlag("touching", true);
  };

  const handleTouchEnd = () => {
    syncVirtualScroll();
    scheduleResume("touching", 1200);
  };

  const handlePointerDown = (event) => {
    if (event.pointerType !== "mouse" || event.button !== 0) return;
    const scroller = scrollerRef.current;
    if (!scroller) return;
    dragSessionRef.current = {
      startX: event.clientX,
      startScrollLeft: scroller.scrollLeft,
      moved: false,
    };
  };

  const handlePointerMove = (event) => {
    const session = dragSessionRef.current;
    const scroller = scrollerRef.current;
    if (!session || !scroller) return;
    const deltaX = event.clientX - session.startX;
    if (!session.moved && Math.abs(deltaX) > 6) {
      session.moved = true;
      suppressClickRef.current = true;
      setPauseFlag("dragging", true);
    }
    if (session.moved) {
      let nextScroll = session.startScrollLeft - deltaX;
      const halfWidth = scroller.scrollWidth / 2;
      if (!prefersReducedMotion && halfWidth > scroller.clientWidth) {
        if (nextScroll < 0) nextScroll += halfWidth;
        else if (nextScroll >= halfWidth) nextScroll -= halfWidth;
      }
      scroller.scrollLeft = nextScroll;
      virtualScrollRef.current = nextScroll;
    }
  };

  const finishMouseDrag = () => {
    if (!dragSessionRef.current) return;
    const wasMoved = dragSessionRef.current.moved;
    dragSessionRef.current = null;
    if (wasMoved) {
      window.setTimeout(() => { suppressClickRef.current = false; }, 60);
      setPauseFlag("dragging", false);
    }
  };

  const handleClickCapture = (event) => {
    if (suppressClickRef.current) {
      event.preventDefault();
      event.stopPropagation();
    }
  };

  const stepScroll = (direction) => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    const stepSize = Math.min(320, Math.max(240, Math.round(scroller.clientWidth * 0.72)));
    const halfWidth = scroller.scrollWidth / 2;
    if (!prefersReducedMotion && halfWidth > scroller.clientWidth && direction < 0 && scroller.scrollLeft < stepSize) {
      scroller.scrollLeft += halfWidth;
      virtualScrollRef.current = scroller.scrollLeft;
    }
    setPauseFlag("touching", true);
    scroller.scrollBy({
      left: direction * stepSize,
      behavior: prefersReducedMotion ? "auto" : "smooth",
    });
    scheduleResume("touching", 1300);
  };

  const handleBlur = (event) => {
    if (!event.currentTarget.contains(event.relatedTarget)) {
      setPauseFlag("focused", false);
    }
  };

  return (
    <div
      className={`auto-scroll-shell${isPaused ? " is-paused" : ""}${className ? ` ${className}` : ""}`}
      role="region"
      aria-roledescription="carousel"
      aria-label={ariaLabel}
      onMouseEnter={() => setPauseFlag("hovered", true)}
      onMouseLeave={() => setPauseFlag("hovered", false)}
      onFocusCapture={(event) => {
        if (typeof event.target?.matches === "function" && event.target.matches(":focus-visible")) {
          setPauseFlag("focused", true);
        }
      }}
      onBlurCapture={handleBlur}
    >
      <div className="auto-scroll-controls" aria-hidden={items.length <= 1}>
        <button
          type="button"
          className="auto-scroll-arrow"
          onClick={() => stepScroll(-1)}
          aria-label={`Scroll ${ariaLabel} left`}
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="m15 18-6-6 6-6" />
          </svg>
        </button>
        <button
          type="button"
          className="auto-scroll-arrow"
          onClick={() => stepScroll(1)}
          aria-label={`Scroll ${ariaLabel} right`}
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="m9 18 6-6-6-6" />
          </svg>
        </button>
      </div>

      <div
        ref={scrollerRef}
        className="auto-scroll-viewport"
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchEnd}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishMouseDrag}
        onPointerCancel={finishMouseDrag}
        onClickCapture={handleClickCapture}
      >
        <div className={`auto-scroll-track${trackClassName ? ` ${trackClassName}` : ""}`}>
          {repeatedItems.map((item, index) => {
            const isClone = !prefersReducedMotion && index >= items.length;
            const isSecondHalf = !prefersReducedMotion && index >= halfCount;
            const itemKey = `${getKey(item, index)}-${index}`;
            return (
              <div
                key={itemKey}
                className="auto-scroll-item"
                aria-hidden={isClone || isSecondHalf ? "true" : undefined}
              >
                {renderItem(item, { isClone: isClone || isSecondHalf, index })}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
