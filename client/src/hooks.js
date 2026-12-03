import { useEffect, useRef, useState } from 'react';

// Smoothly animates a number toward its new value.
export function useAnimatedNumber(value, duration = 600) {
  const [shown, setShown] = useState(value);
  const fromRef = useRef(value);
  useEffect(() => {
    const from = fromRef.current;
    if (from === value) return;
    let raf;
    const start = performance.now();
    const step = (now) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      const v = from + (value - from) * eased;
      fromRef.current = v;
      setShown(v);
      if (t < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value, duration]);
  return shown;
}

export function usePrevious(value) {
  const ref = useRef(value);
  const [prev, setPrev] = useState(value);
  useEffect(() => {
    if (ref.current !== value) {
      setPrev(ref.current);
      ref.current = value;
    }
  }, [value]);
  return prev;
}

export function useEscape(onEscape) {
  useEffect(() => {
    const h = (e) => e.key === 'Escape' && onEscape();
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [onEscape]);
}
