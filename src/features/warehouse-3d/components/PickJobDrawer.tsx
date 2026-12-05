'use client';

import type { ReactElement } from 'react';
import { useState } from 'react';
import { warehouseDataset } from '../domain/dataset';
import type { PickRoutePlan } from '../domain/warehouseAnalytics';
import { formatDateTime, formatQuantity, getStopNumberBySpaceId, humanize, PICK_ITEM_STATUS_LABEL, pluralize } from '../domain/warehouseAnalytics';
import type { WarehouseCode } from '../domain/types';
import { useWarehouseStoreInstance } from '../domain/warehouseStore';
import type { RouteStrategy } from '../domain/warehouseStore';
import { Badge, DrawerShell, Field, pickStatusTone } from './LevelDetailDrawer';

interface PickJobDrawerProps {
  warehouseCode: WarehouseCode;
  activePickJobId: string | null;
  routePlan: PickRoutePlan | null;
  routeStrategy: RouteStrategy;
  onClose: () => void;
}

const meters = (value: number) => `${value.toFixed(0)} m`;

/** Stage 3 pick jobs (`PKJ-*` / `TAG-*`): sheet-order vs 2-opt aisle route comparison, stop list and 3D route toggle. */
export function PickJobDrawer({ warehouseCode, activePickJobId, routePlan, routeStrategy, onClose }: PickJobDrawerProps): ReactElement {
  const store = useWarehouseStoreInstance();
  const [focusedLine, setFocusedLine] = useState<{ jobId: string; itemId: string } | null>(null);
  const jobs = warehouseDataset.pickJobs.filter((view) => view.warehouseCode === warehouseCode);
  const active = activePickJobId ? warehouseDataset.pickJobs.find((view) => view.job.id === activePickJobId) : undefined;
  const stopNumberBySpaceId = routePlan ? getStopNumberBySpaceId(routePlan, routeStrategy) : null;
  const stopCount = stopNumberBySpaceId?.size ?? 0;
  const orderedItems = active
    ? routeStrategy === 'optimized' && stopNumberBySpaceId
      ? active.items.slice().sort((a, b) => {
          const stopA = stopNumberBySpaceId.get((a.actualWarehouseSpace ?? a.suggestedWarehouseSpace)?.id ?? '') ?? Infinity;
          const stopB = stopNumberBySpaceId.get((b.actualWarehouseSpace ?? b.suggestedWarehouseSpace)?.id ?? '') ?? Infinity;
          return stopA !== stopB ? stopA - stopB : a.lineNumber - b.lineNumber;
        })
      : active.items
    : [];

  return (
    <DrawerShell
      title={active ? active.job.pickJobNumber : 'Pick jobs'}
      onBack={active ? () => store.openPickJob(null) : undefined}
      headerActions={
        active && routePlan && routePlan.stops.length > 0 ? (
          <button type="button" className="btn btn-sm" title="Fit route in view" onClick={() => store.requestRoute()}>
            Fit route
          </button>
        ) : undefined
      }
      onClose={onClose}
    >
      {!active && (
        <div className="drawer-section">
          {!jobs.length && <p className="muted">No pick jobs for {warehouseCode}. Switch warehouse to see jobs for W01, W02 or W05.</p>}
          {jobs.map((view) => (
            <button type="button" className="card-row card-link" key={view.job.id} onClick={() => store.openPickJob(view.job.id)}>
              <div className="card-row-head">
                <span className="card-title">
                  <span className="card-title-text">{view.job.pickJobNumber}</span>
                </span>
                <span className="card-head-badges">
                  {view.job.priority === 'URGENT' && <Badge tone="urgent">Urgent</Badge>}
                  <Badge tone={view.job.pickJobStatus === 'COMPLETED' ? 'ok' : 'info'}>{humanize(view.job.pickJobStatus)}</Badge>
                </span>
              </div>
              <div className="card-sub">{pluralize(view.items.length, 'Item', 'Items')}</div>
            </button>
          ))}
        </div>
      )}

      {active && (
        <>
          <div className="drawer-section">
            <div className="field-grid">
              <Field label="Status" value={humanize(active.job.pickJobStatus)} />
              <Field label="Priority" value={active.job.priority === 'URGENT' ? 'Urgent' : 'Normal'} />
              <Field label="Assigned" value={formatDateTime(active.job.assignedAt)} />
              <Field label="Required" value={formatDateTime(active.job.requiredAt)} />
            </div>
          </div>

          <div className="drawer-section">
            <h3>Route comparison</h3>
            {routePlan && routePlan.stops.length > 0 ? (
              <>
                <div className="seg seg-wide" role="group" aria-label="Route">
                  <button type="button" className={routeStrategy === 'sheet' ? 'is-on' : ''} onClick={() => store.setRouteStrategy('sheet')}>
                    Sheet order · {meters(routePlan.sheet.length)}
                  </button>
                  <button type="button" className={routeStrategy === 'optimized' ? 'is-on' : ''} onClick={() => store.setRouteStrategy('optimized')}>
                    Optimized · {meters(routePlan.optimized.length)}
                  </button>
                </div>
                {routePlan.savingRatio > 0.005 && (
                  <p className="route-saving">
                    2-opt saves {(routePlan.savingRatio * 100).toFixed(0)}% ({meters(routePlan.sheet.length - routePlan.optimized.length)})
                  </p>
                )}
              </>
            ) : (
              <p className="muted">No stop levels from this job could be located in the {warehouseCode} layout.</p>
            )}
            {routePlan && routePlan.unresolvedItems.length > 0 && (
              <p className="muted small">
                {routePlan.unresolvedItems.length === 1 ? '1 item has' : `${routePlan.unresolvedItems.length} items have`} no level in this layout.
              </p>
            )}
          </div>

          <div className="drawer-section">
            <h3>
              Pick items ({stopCount > 0 ? `${pluralize(stopCount, 'stop')} · ` : ''}
              {pluralize(active.items.length, 'item')})
            </h3>
            {orderedItems.map((item) => {
              const targetSpace = item.actualWarehouseSpace ?? item.suggestedWarehouseSpace;
              const stopNumber = targetSpace && stopNumberBySpaceId ? stopNumberBySpaceId.get(targetSpace.id) : undefined;
              const isFocused = focusedLine?.jobId === active.job.id && focusedLine.itemId === item.id;
              return (
                <div
                  key={item.id}
                  role={targetSpace ? 'button' : undefined}
                  tabIndex={targetSpace ? 0 : undefined}
                  className={`card-row${targetSpace ? ' card-link' : ''}${isFocused ? ' is-on' : ''}`}
                  onClick={() => {
                    if (!targetSpace) return;
                    setFocusedLine({ jobId: active.job.id, itemId: item.id });
                    store.focusLevel(targetSpace.id);
                  }}
                  onKeyDown={(event) => {
                    if (!targetSpace) return;
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault();
                      setFocusedLine({ jobId: active.job.id, itemId: item.id });
                      store.focusLevel(targetSpace.id);
                    }
                  }}
                >
                  <div className="card-row-head">
                    <span className="card-title">
                      {stopCount > 1 && stopNumber !== undefined && <span className="stop-no">{stopNumber}</span>}
                      <span className="card-title-text">{item.tagNumber}</span>
                    </span>
                    <Badge tone={pickStatusTone(item.pickItemStatus)}>{PICK_ITEM_STATUS_LABEL[item.pickItemStatus]}</Badge>
                  </div>
                  <div className="card-body">
                    <div className="card-body-main">
                      <div className="card-primary clamp">{item.materialItem.stockCode}</div>
                      <div className="card-sub">{item.materialItem.stockNumber}</div>
                    </div>
                    <span className="card-qty">
                      {formatQuantity(item.pickedQuantity)} / {formatQuantity(item.plannedQuantity)} {item.materialItem.unitOfMeasurement}
                    </span>
                  </div>
                  <div className="card-footer">
                    <div className="card-footer-row">
                      {targetSpace ? (
                        <button
                          type="button"
                          className="entity-link"
                          title={`Inspect ${targetSpace.code}`}
                          onClick={(event) => {
                            event.stopPropagation();
                            store.selectLevel(targetSpace.id, { fly: true });
                          }}
                        >
                          <span>{targetSpace.code}</span>
                          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <path d="M7 17 17 7M9 7h8v8" />
                          </svg>
                        </button>
                      ) : (
                        <span className="card-meta-text">—</span>
                      )}
                      {item.productionBatch && <span className="card-meta-text">Batch {item.productionBatch.batchNumber}</span>}
                    </div>
                    <div className="card-dest">
                      <span className="card-dest-label">To</span>
                      <span className="card-dest-value" title={`${item.receivingStorageLocation.code} ${item.receivingStorageLocation.name}`}>
                        {item.receivingStorageLocation.code} {item.receivingStorageLocation.name}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
    </DrawerShell>
  );
}
