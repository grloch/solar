// O que falta no navegador de celulares antigos (o WebView do Android 5, que para por volta do Chrome 95; o mínimo das
// telas é o Chrome 87, ver vite.config.mjs). Importado antes de tudo no main.tsx. No Electron nada disto é usado.
export {};

// structuredClone (Chrome 98): as telas só copiam dados simples (listas, objetos, texto e números).
if (typeof globalThis.structuredClone !== 'function') {
  (globalThis as { structuredClone: unknown }).structuredClone = <T,>(v: T): T => (v === undefined ? v : JSON.parse(JSON.stringify(v)));
}
// Array.prototype.at e String.prototype.at (Chrome 92).
for (const tipo of [Array.prototype, String.prototype] as unknown as { at?: unknown }[]) {
  if (typeof tipo.at !== 'function') {
    Object.defineProperty(tipo, 'at', {
      configurable: true,
      writable: true,
      value(this: ArrayLike<unknown>, i: number) {
        const n = Math.trunc(i) || 0;
        const k = n < 0 ? this.length + n : n;
        return k >= 0 && k < this.length ? this[k] : undefined;
      },
    });
  }
}
