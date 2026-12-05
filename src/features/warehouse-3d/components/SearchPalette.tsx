'use client';

import type { ReactElement } from 'react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { SEARCH_KIND_LABEL, searchEntries } from '../domain/warehouseAnalytics';
import { useWarehouseState, useWarehouseStoreInstance } from '../domain/warehouseStore';

/** Cmd/Ctrl+K (or `/`) palette searching levels, materials, lots, pick jobs, tags, dispatches, deliveries and batches. */
export function SearchPalette(): ReactElement | null {
  const store = useWarehouseStoreInstance();
  const open = useWarehouseState((state) => state.searchOpen);
  const [query, setQuery] = useState('');
  const [cursor, setCursor] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const results = useMemo(() => searchEntries(query), [query]);

  useEffect(() => {
    if (open) {
      setQuery('');
      setCursor(0);
      const frame = requestAnimationFrame(() => inputRef.current?.focus());
      return () => cancelAnimationFrame(frame);
    }
    return undefined;
  }, [open]);

  if (!open) return null;
  return (
    <div className="palette-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && store.openSearch(false)}>
      <div className="palette glass" role="dialog" aria-label="Global search">
        <input
          ref={inputRef}
          autoFocus
          className="palette-input"
          value={query}
          placeholder="Level code, stock number, lot, PKJ-…, TAG-…, WD-…, IDV-…, batch"
          onChange={(event) => {
            setQuery(event.target.value);
            setCursor(0);
          }}
          onKeyDown={(event) => {
            if (event.key === 'ArrowDown') {
              event.preventDefault();
              setCursor((value) => Math.min(results.length - 1, value + 1));
            } else if (event.key === 'ArrowUp') {
              event.preventDefault();
              setCursor((value) => Math.max(0, value - 1));
            } else if (event.key === 'Enter' && results[cursor]) {
              store.applySearchEntry(results[cursor]);
            } else if (event.key === 'Escape') {
              store.openSearch(false);
            }
          }}
        />
        <ul className="palette-list">
          {!query.trim() && <li className="palette-empty">Type to search across all four warehouses.</li>}
          {query.trim() && !results.length && <li className="palette-empty">No matches for “{query}”.</li>}
          {results.map((entry, index) => (
            <li key={entry.id}>
              <button type="button" className={`palette-row${index === cursor ? ' is-on' : ''}`} onMouseEnter={() => setCursor(index)} onClick={() => store.applySearchEntry(entry)}>
                <span className={`kind kind-${entry.kind}`}>{SEARCH_KIND_LABEL[entry.kind]}</span>
                <span className="palette-main">
                  <b>{entry.title}</b>
                  <span>{entry.subtitle}</span>
                </span>
                {entry.warehouseCode && <span className="palette-wh">{entry.warehouseCode}</span>}
              </button>
            </li>
          ))}
        </ul>
        <div className="palette-foot">
          <span>↑↓ navigate</span>
          <span>↵ open</span>
          <span>esc close</span>
        </div>
      </div>
    </div>
  );
}
