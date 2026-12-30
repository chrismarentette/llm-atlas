/**
 * True for static GitHub Pages builds and single-file offline HTML editions,
 * where no Express /api/* backend proxy is running alongside the UI.
 */
export const IS_STATIC_BUILD: boolean =
  import.meta.env.VITE_STATIC_BUILD === 'true' ||
  (typeof window !== 'undefined' && window.location.protocol === 'file:');
