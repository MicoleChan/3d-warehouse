'use client';

import type { ReactElement } from 'react';
import { useMemo } from 'react';
import type { WarehouseCode } from '../domain/types';
import { WAREHOUSE_SUMMARIES } from '../domain/types';
import { buildEventFeed, computeKpis, formatDateTime, formatQuantity, PICK_ITEM_STATUS_LABEL, STOCK_STATUS_COLOR, STOCK_STATUS_LABEL } from '../domain/warehouseAnalytics';
import type { PickItemStatus, StockStatus } from '../domain/types';
import { getWarehouseLayout } from '../domain/warehouseLayout';
import { useWarehouseState, useWarehouseStoreInstance } from '../domain/warehouseStore';

const STATUS_ORDER: PickItemStatus[] = ['PLANNED', 'PICKED', 'DISPATCH_VERIFIED', 'DISPATCHED'];
const PICK_RAMP = 'linear-gradient(90deg, #dbe5f8, #9b8af4 35%, #f472b6 70%, #f59e0b)';
const CAMPUS_SPOT_BUTTONS = [
  { name: 'main', label: 'Main block' },
  { name: 'wing', label: 'Assembly wing' },
  { name: 'annex', label: 'Office annex' },
  { name: 'gate', label: 'Gate' },
  { name: 'solar', label: 'Solar roof' },
] as const;

function Icon({ path }: { path: string }): ReactElement {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={path} />
    </svg>
  );
}

/** KPI rail, operational feed, colour legend, tool dock and camera buttons drawn over the 3D stage. */
export function HudOverlay({ warehouseCode, hideLegend }: { warehouseCode: WarehouseCode | null; hideLegend: boolean }): ReactElement {
  const store = useWarehouseStoreInstance();
  const heatMode = useWarehouseState((state) => state.heatMode);
  const activeTool = useWarehouseState((state) => state.activeTool);
  const kpis = useMemo(() => computeKpis(warehouseCode ? getWarehouseLayout(warehouseCode) : null, warehouseCode), [warehouseCode]);
  const feed = useMemo(() => buildEventFeed(warehouseCode, 6), [warehouseCode]);
  const title = warehouseCode ? WAREHOUSE_SUMMARIES[warehouseCode] : null;

  return (
    <>
      <section className="rail glass" aria-label="Key metrics">
        <div className="rail-head">
          <span className="live-dot" />
          <span>{warehouseCode ?? 'Factory campus'}</span>
          <span className="rail-sep">·</span>
          <span className="rail-title">{title ? title.title.replace(/^W\d+ · /, '') : 'Site overview'}</span>
        </div>
        {warehouseCode ? (
          <>
            <div className="kpi kpi-cap">
              <div className="kpi-l">Storage utilization</div>
              <div className="kpi-v">
                <span className="big">{(kpis.utilization * 100).toFixed(1)}</span>
                <span className="unit">%</span>
              </div>
              <div className="capz-bar">
                <i style={{ width: `${Math.min(100, kpis.utilization * 100)}%` }} />
              </div>
              <div className="kpi-foot">
                {kpis.stockedBins} of {kpis.totalBins} bins hold stock · {kpis.lotCount} lots
              </div>
            </div>
            <div className="kpi">
              <div className="kpi-l">On hand · reserved · available</div>
              {kpis.quantityByUnit.length ? (
                kpis.quantityByUnit.map((row) => (
                  <div className="qty-line" key={row.unit}>
                    <b>{formatQuantity(row.onHand)}</b>
                    <span>{formatQuantity(row.reserved)}</span>
                    <span>{formatQuantity(row.available)}</span>
                    <em>{row.unit}</em>
                  </div>
                ))
              ) : (
                <div className="kpi-foot">No stock recorded for {warehouseCode}.</div>
              )}
            </div>
            <div className="kpi-grid">
              <div className="kpi">
                <div className="kpi-l">Pick jobs</div>
                <div className="kpi-v">
                  <span className="mid">{kpis.pickJobCount}</span>
                </div>
              </div>
              <div className="kpi">
                <div className="kpi-l">Dispatches</div>
                <div className="kpi-v">
                  <span className="mid">{kpis.dispatchCounts.INTEGRATED + kpis.dispatchCounts.ZONE_DIRECT}</span>
                </div>
                <div className="kpi-foot">
                  {kpis.dispatchCounts.INTEGRATED} integrated · {kpis.dispatchCounts.ZONE_DIRECT} zone-direct
                </div>
              </div>
            </div>
            <div className="chips">
              {STATUS_ORDER.map((status) => (
                <span className="chip" key={status}>
                  {PICK_ITEM_STATUS_LABEL[status]} <b>{kpis.pickItemStatusCounts[status]}</b>
                </span>
              ))}
              <span className="chip">
                Deliveries <b>{kpis.deliveryCount}</b>
              </span>
            </div>
          </>
        ) : (
          <div className="kpi">
            <div className="kpi-l">Factory campus</div>
            <p className="muted">A stylised 3D plan of the manufacturing site. Use the shortcuts below to fly the camera to a building, or pick a warehouse in the top bar.</p>
            <div className="chips">
              {CAMPUS_SPOT_BUTTONS.map((spot) => (
                <button type="button" className="chip chip-btn" key={spot.name} onClick={() => store.requestSpot(spot.name)}>
                  {spot.label}
                </button>
              ))}
            </div>
          </div>
        )}
        <div className="feed">
          <div className="feed-h">Operations feed</div>
          <ul className="feed-l">
            {feed.map((event) => (
              <li className="ev" key={event.id}>
                <span className="ev-t">{formatDateTime(event.time).replace(' UTC', '')}</span>
                <span className={`ev-dot k-${event.kind}`} />
                <span className="ev-x">{event.text}</span>
              </li>
            ))}
            {!feed.length && <li className="ev muted">No operational events.</li>}
          </ul>
        </div>
      </section>

      {warehouseCode && !hideLegend && (
        <div className="legend glass" aria-label="Legend">
          <div className="legend-l">Bin colouring</div>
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
                <span>Planned lines</span>
              </div>
            </div>
          )}
          <p className="legend-note">Click any rack bin for lots, grade and quantities. Right-drag to rotate.</p>
        </div>
      )}

      {warehouseCode && (
        <div className="tooldock glass" role="toolbar" aria-label="Tools">
          <button type="button" className={`tool${activeTool === 'inspect' ? ' is-on' : ''}`} onClick={() => store.setTool('inspect')}>
            <Icon path="M3 3l7 17 2.5-7.5L20 10z" />
            Inspect bins
          </button>
          <button type="button" className={`tool${activeTool === 'route' ? ' is-on' : ''}`} onClick={() => store.setTool(activeTool === 'route' ? 'inspect' : 'route')}>
            <Icon path="M5 19c0-8 14-4 14-14M5 19a2 2 0 1 0 0 .01M19 5a2 2 0 1 0 0 .01" />
            Pick jobs &amp; routes
          </button>
        </div>
      )}

      <div className="camctl" role="group" aria-label="Camera">
        <button type="button" className="cam-btn glass" aria-label="Zoom in" onClick={() => store.requestZoom(1.35)}>
          +
        </button>
        <button type="button" className="cam-btn glass" aria-label="Zoom out" onClick={() => store.requestZoom(1 / 1.35)}>
          −
        </button>
        <button type="button" className="cam-btn glass" aria-label="Rotate left" onClick={() => store.requestRotate(-0.4)}>
          ↶
        </button>
        <button type="button" className="cam-btn glass" aria-label="Rotate right" onClick={() => store.requestRotate(0.4)}>
          ↷
        </button>
        <button type="button" className="cam-btn glass" aria-label="Reset view" onClick={() => store.requestHome()}>
          ⌂
        </button>
      </div>
      <div className="cam-hint">Drag to pan · right-drag to rotate · scroll to zoom</div>
    </>
  );
}
