export function safeReturnTo(value: string | null, origin: string): string {
  if (!value?.startsWith('/') || /[\\\u0000-\u001f\u007f]/u.test(value)) return '/';
  try {
    const base = new URL(origin);
    const target = new URL(value, base);
    if (target.origin !== base.origin) return '/';
    return target.pathname + target.search + target.hash;
  } catch { return '/'; }
}
