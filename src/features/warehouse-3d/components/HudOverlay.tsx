'use client';

import type { ReactElement } from 'react';
import { useState } from 'react';
import type { StockStatus, WarehouseCode } from '../domain/types';
import { STOCK_STATUS_COLOR, STOCK_STATUS_LABEL } from '../domain/warehouseAnalytics';
import { useWarehouseState, useWarehouseStoreInstance } from '../domain/warehouseStore';

const PICK_RAMP = 'linear-gradient(90deg, #dbe5f8, #9b8af4 35%, #f472b6 70%, #f59e0b)';

function Icon({ path }: { path: string }): ReactElement {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={path} />
    </svg>
  );
}

/** Collapsible level colouring legend, tool dock and camera buttons drawn over the 3D stage. */
export function HudOverlay({ warehouseCode, hideLegend }: { warehouseCode: WarehouseCode | null; hideLegend: boolean }): ReactElement {
  const store = useWarehouseStoreInstance();
  const heatMode = useWarehouseState((state) => state.heatMode);
  const activeTool = useWarehouseState((state) => state.activeTool);
  const [legendOpen, setLegendOpen] = useState(false);

  return (
    <>
      {warehouseCode && !hideLegend && (
        <div className="legend-wrap">
          <button
            type="button"
            className={`legend-toggle glass${legendOpen ? ' is-on' : ''}`}
            aria-expanded={legendOpen}
            aria-controls="level-colouring-panel"
            onClick={() => setLegendOpen((open) => !open)}
          >
            <Icon path="M12 2l9 4.5-9 4.5-9-4.5L12 2zm0 9l9 4.5-9 4.5-9-4.5 9-4.5z" />
            <span>Level colouring</span>
          </button>
          {legendOpen && (
            <div id="level-colouring-panel" className="legend glass" aria-label="Legend">
              <div className="legend-l">Level colouring</div>
              <div className="seg" role="group" aria-label="Colour mode">
                <button type="button" className={heatMode === 'stock' ? 'is-on' : ''} onClick={() => store.setHeatMode('stock')}>
                  Stock Level
                </button>
                <button type="button" className={heatMode === 'pick' ? 'is-on' : ''} onClick={() => store.setHeatMode('pick')}>
                  Pick Activity
                </button>
              </div>
              {heatMode === 'stock' ? (
                <ul className="legend-list">
                  {(['healthy', 'low', 'reserved', 'empty'] as StockStatus[]).map((status) => (
                    <li key={status}>
                      <i style={{ background: STOCK_STATUS_COLOR[status] }} />
                      {STOCK_STATUS_LABEL[status]}
                    </li>
                  ))}
                </ul>
              ) : (
                <div>
                  <div className="ramp" style={{ background: PICK_RAMP }} />
                  <div className="ramp-labels">
                    <span>No picks</span>
                    <span>Planned items</span>
                  </div>
                </div>
              )}
              <p className="legend-note">Click any rack level to auto-align and inspect lots, grade and quantities.</p>
            </div>
          )}
        </div>
      )}

      {warehouseCode && (
        <div className="tooldock glass" role="toolbar" aria-label="Tools">
          <button type="button" className={`tool${activeTool === 'inspect' ? ' is-on' : ''}`} onClick={() => store.setTool('inspect')}>
            <Icon path="M3 3l7 17 2.5-7.5L20 10z" />
            Inspect levels
          </button>
          <button type="button" className={`tool${activeTool === 'route' ? ' is-on' : ''}`} onClick={() => store.setTool(activeTool === 'route' ? 'inspect' : 'route')}>
            <Icon path="M5 19c0-8 14-4 14-14M5 19a2 2 0 1 0 0 .01M19 5a2 2 0 1 0 0 .01" />
            Pick jobs &amp; routes
          </button>
        </div>
      )}

      <div className="camctl" role="group" aria-label="Camera">
        <button type="button" className="cam-btn glass" aria-label="Zoom in" title="Zoom in" onClick={() => store.requestZoom(1.35)}>
          +
        </button>
        <button type="button" className="cam-btn glass" aria-label="Zoom out" title="Zoom out" onClick={() => store.requestZoom(1 / 1.35)}>
          −
        </button>
        <button type="button" className="cam-btn glass" aria-label="Rotate 90° left" title="Previous isometric angle" onClick={() => store.requestSnapRotate(1)}>
          ↶
        </button>
        <button type="button" className="cam-btn glass" aria-label="Rotate 90° right" title="Next isometric angle" onClick={() => store.requestSnapRotate(-1)}>
          ↷
        </button>
        <button type="button" className="cam-btn glass" aria-label="Flip front / back 180°" title="Flip front / back view" onClick={() => store.requestSnapRotate(2)}>
          ⇄
        </button>
        <button type="button" className="cam-btn glass" aria-label="Reset view" title="Reset default view" onClick={() => store.requestHome()}>
          ⌂
        </button>
      </div>
    </>
  );
}
