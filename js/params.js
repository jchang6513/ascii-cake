export const MAX_CANDLES = 20, MAX_NAME = 12;

export function readParams(search) {
  const q = new URLSearchParams(search);
  const n = parseInt(q.get('candles'), 10);
  return {
    name: [...(q.get('name') || '').trim()].slice(0, MAX_NAME).join(''),
    candles: Number.isFinite(n) ? Math.min(MAX_CANDLES, Math.max(1, n)) : 5,
  };
}

export function shareUrl(base, { name, candles }) {
  const u = new URL(base);
  u.search = '';
  u.hash = '';
  if (name.trim()) u.searchParams.set('name', name.trim());
  u.searchParams.set('candles', candles);
  // LINE 內建瀏覽器多半拿不到麥克風，這個參數會讓它改用外部瀏覽器開啟
  u.searchParams.set('openExternalBrowser', '1');
  return u.href;
}
