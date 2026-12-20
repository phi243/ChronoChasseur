/** Attend `p` au plus `ms` millisecondes (le travail continue ensuite en arrière-plan). */
export function withTimeout<T>(p: Promise<T>, ms: number, fallback: T): Promise<T> {
  return new Promise((resolve) => {
    const tm = setTimeout(() => resolve(fallback), ms);
    p.then((v) => { clearTimeout(tm); resolve(v); }, () => { clearTimeout(tm); resolve(fallback); });
  });
}
