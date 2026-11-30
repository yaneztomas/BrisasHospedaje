import { useCallback, useEffect, useRef, useState } from 'react';

export function useCarousel(
  trackRef,
  { gap = 18, loop = true, dragMultiplier = 1.4, itemCount = 0 } = {}
) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [isGrabbing, setIsGrabbing] = useState(false);
  const dragState = useRef({
    isDown: false,
    startX: 0,
    startScrollLeft: 0,
  });

  const getScrollStep = useCallback(() => {
    const track = trackRef.current;
    if (!track) return 360;
    const card = track.querySelector('.service-card-item');
    return card ? card.offsetWidth + gap : 360;
  }, [trackRef, gap]);

  const updateDots = useCallback(() => {
    const track = trackRef.current;
    if (!track || itemCount <= 1) {
      setActiveIndex(0);
      return;
    }
    const maxScroll = track.scrollWidth - track.clientWidth;
    if (maxScroll <= 5) {
      setActiveIndex(0);
      return;
    }
    const progress = Math.max(0, Math.min(1, track.scrollLeft / maxScroll));
    setActiveIndex(Math.round(progress * (itemCount - 1)));
  }, [trackRef, itemCount]);

  useEffect(() => {
    const track = trackRef.current;
    if (!track) return undefined;

    track.addEventListener('scroll', updateDots, { passive: true });
    window.addEventListener('resize', updateDots);
    const timer = window.setTimeout(updateDots, 350);

    return () => {
      track.removeEventListener('scroll', updateDots);
      window.removeEventListener('resize', updateDots);
      window.clearTimeout(timer);
    };
  }, [trackRef, updateDots]);

  useEffect(() => {
    const handleMouseUp = () => {
      if (dragState.current.isDown) {
        dragState.current.isDown = false;
        setIsGrabbing(false);
      }
    };
    window.addEventListener('mouseup', handleMouseUp);
    return () => window.removeEventListener('mouseup', handleMouseUp);
  }, []);

  const next = useCallback(() => {
    const track = trackRef.current;
    if (!track) return;
    const step = getScrollStep();
    const maxScroll = track.scrollWidth - track.clientWidth;
    if (loop && track.scrollLeft >= maxScroll - 15) {
      track.scrollTo?.({ left: 0, behavior: 'smooth' });
    } else {
      track.scrollBy?.({ left: step, behavior: 'smooth' });
    }
  }, [trackRef, getScrollStep, loop]);

  const prev = useCallback(() => {
    const track = trackRef.current;
    if (!track) return;
    const step = getScrollStep();
    const maxScroll = track.scrollWidth - track.clientWidth;
    if (loop && track.scrollLeft <= 15) {
      track.scrollTo?.({ left: maxScroll, behavior: 'smooth' });
    } else {
      track.scrollBy?.({ left: -step, behavior: 'smooth' });
    }
  }, [trackRef, getScrollStep, loop]);

  const goTo = useCallback(
    (index) => {
      const track = trackRef.current;
      if (!track || itemCount <= 1) return;
      const maxScroll = track.scrollWidth - track.clientWidth;
      const target = (index / (itemCount - 1)) * maxScroll;
      track.scrollTo?.({ left: target, behavior: 'smooth' });
    },
    [trackRef, itemCount]
  );

  const onMouseDown = useCallback(
    (e) => {
      const track = trackRef.current;
      if (!track) return;
      dragState.current.isDown = true;
      dragState.current.startX = e.pageX - track.offsetLeft;
      dragState.current.startScrollLeft = track.scrollLeft;
      setIsGrabbing(true);
    },
    [trackRef]
  );

  const onMouseMove = useCallback(
    (e) => {
      const track = trackRef.current;
      if (!dragState.current.isDown || !track) return;
      e.preventDefault();
      const x = e.pageX - track.offsetLeft;
      const walk = (x - dragState.current.startX) * dragMultiplier;
      track.scrollLeft = dragState.current.startScrollLeft - walk;
    },
    [trackRef, dragMultiplier]
  );

  return {
    count: itemCount,
    activeIndex,
    prev,
    next,
    goTo,
    isGrabbing,
    bind: {
      onMouseDown,
      onMouseMove,
    },
  };
}
