'use client';

import type { ReactElement } from 'react';
import { useEffect, useState } from 'react';
import type { ViewMode } from '../domain/types';
import { WAREHOUSE_CODES, WAREHOUSE_SUMMARIES } from '../domain/types';
import { useWarehouseState, useWarehouseStoreInstance } from '../domain/warehouseStore';

const VIEW_TABS: { mode: ViewMode; label: string }[] = [
  { mode: 'scene', label: 'Scene' },
  { mode: 'inventory', label: 'Inventory' },
  { mode: 'pickJobs', label: 'Pick Jobs' },
  { mode: 'dispatches', label: 'Dispatches & Logistics' },
];

export function TopBar(): ReactElement {
  const store = useWarehouseStoreInstance();
  const sceneTarget = useWarehouseState((state) => state.sceneTarget);
  const viewMode = useWarehouseState((state) => state.viewMode);
  const [shortcut, setShortcut] = useState('Ctrl K');
  useEffect(() => {
    if (/Mac/.test(navigator.platform)) setShortcut('⌘K');
  }, []);

  return (
    <header className="topbar">
      <div className="top-center">
        <div className="wh-pills" role="group" aria-label="Warehouse">
          <button type="button" className={`wh-pill wh-pill-factory${sceneTarget === 'FACTORY' ? ' is-on' : ''}`} aria-pressed={sceneTarget === 'FACTORY'} onClick={() => store.setSceneTarget('FACTORY')}>
            Factory
          </button>
          {WAREHOUSE_CODES.map((code) => (
            <button key={code} type="button" className={`wh-pill${sceneTarget === code ? ' is-on' : ''}`} aria-pressed={sceneTarget === code} title={WAREHOUSE_SUMMARIES[code].subtitle} onClick={() => store.setSceneTarget(code)}>
              {WAREHOUSE_SUMMARIES[code].pillLabel}
            </button>
          ))}
        </div>
        <nav className="view-tabs" aria-label="View">
          {VIEW_TABS.map((tab) => (
            <button key={tab.mode} type="button" className={`nav-a${viewMode === tab.mode ? ' is-on' : ''}`} onClick={() => store.setViewMode(tab.mode)}>
              {tab.label}
            </button>
          ))}
        </nav>
      </div>
      <div className="top-right">
        <button type="button" className="search-btn glass-soft" onClick={() => store.openSearch(true)}>
          <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" />
          </svg>
          <span>Search levels, lots, jobs…</span>
          <kbd>{shortcut}</kbd>
        </button>
      </div>
    </header>
  );
}
