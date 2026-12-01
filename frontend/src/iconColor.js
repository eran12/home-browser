import { useEffect, useState } from 'react';

// Picks the most vivid colour of an app icon, so each tile can glow in its
// app's own colour. Results are cached per URL for the session.
const cache = new Map();

function extract(img) {
  const size = 24;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, size, size);
  const { data } = ctx.getImageData(0, 0, size, size);

  // Bucket pixels by hue, weight by saturation; ignore transparent, grey, near-white/black.
  const buckets = new Map();
  for (let i = 0; i < data.length; i += 4) {
    const [r, g, b, a] = [data[i], data[i + 1], data[i + 2], data[i + 3]];
    if (a < 128) continue;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const sat = max === 0 ? 0 : (max - min) / max;
    if (sat < 0.25 || max < 50) continue;
    const key = `${r >> 5}-${g >> 5}-${b >> 5}`;
    const e = buckets.get(key) || { r: 0, g: 0, b: 0, w: 0 };
    e.r += r * sat; e.g += g * sat; e.b += b * sat; e.w += sat;
    buckets.set(key, e);
  }
  let best = null;
  for (const e of buckets.values()) if (!best || e.w > best.w) best = e;
  if (!best || best.w < 4) return null;
  return `rgb(${Math.round(best.r / best.w)} ${Math.round(best.g / best.w)} ${Math.round(best.b / best.w)})`;
}

export function useIconColor(url) {
  const [color, setColor] = useState(() => cache.get(url) ?? null);
  useEffect(() => {
    if (!url || cache.has(url)) {
      setColor(cache.get(url) ?? null);
      return;
    }
    let alive = true;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      let c = null;
      try { c = extract(img); } catch { /* tainted canvas: no CORS */ }
      cache.set(url, c);
      if (alive) setColor(c);
    };
    img.onerror = () => cache.set(url, null);
    img.src = url;
    return () => { alive = false; };
  }, [url]);
  return color;
}
