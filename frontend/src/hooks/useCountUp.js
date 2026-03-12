import { useEffect, useState } from 'react';

function easeOutCubic(t) {
  return 1 - (1 - t) ** 3;
}

export function useCountUp(targetValue, durationMs = 900, enabled = true) {
  const [displayValue, setDisplayValue] = useState(0);

  useEffect(() => {
    const safeTarget = Number(targetValue) || 0;
    if (!enabled) {
      setDisplayValue(safeTarget);
      return undefined;
    }

    let rafId = 0;
    const start = performance.now();
    const from = 0;

    const tick = (now) => {
      const elapsed = now - start;
      const progress = Math.min(1, elapsed / durationMs);
      const eased = easeOutCubic(progress);
      setDisplayValue(from + (safeTarget - from) * eased);
      if (progress < 1) {
        rafId = requestAnimationFrame(tick);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [durationMs, enabled, targetValue]);

  return displayValue;
}

