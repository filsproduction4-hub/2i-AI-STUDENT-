const CATALOG_UPDATED_EVENT = '2i:catalog-updated';

/**
 * Broadcasts an in-app synchronization signal whenever domains, chapters,
 * subdomains, or published knowledge items are modified.
 */
export function notifyCatalogUpdated(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(CATALOG_UPDATED_EVENT));
}

export function subscribeCatalogUpdated(listener: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = () => listener();
  window.addEventListener(CATALOG_UPDATED_EVENT, handler);
  return () => {
    window.removeEventListener(CATALOG_UPDATED_EVENT, handler);
  };
}
