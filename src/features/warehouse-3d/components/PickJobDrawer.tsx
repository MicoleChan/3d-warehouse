'use client';

import type { ReactElement } from 'react';
import { warehouseDataset } from '../domain/dataset';
import type { PickRoutePlan } from '../domain/warehouseAnalytics';
import { formatDateTime, formatQuantity, humanize, PICK_ITEM_STATUS_LABEL } from '../domain/warehouseAnalytics';
import type { WarehouseCode } from '../domain/types';
import { useWarehouseStoreInstance } from '../domain/warehouseStore';
import type { RouteStrategy } from '../domain/warehouseStore';
import { Badge, DrawerShell, Field, pickStatusTone } from './BinDetailDrawer';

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
  const jobs = warehouseDataset.pickJobs.filter((view) => view.warehouseCode === warehouseCode);
  const active = activePickJobId ? warehouseDataset.pickJobs.find((view) => view.job.id === activePickJobId) : undefined;

  return (
    <DrawerShell eyebrow={`${warehouseCode} · Stage 3`} title={active ? active.job.pickJobNumber : 'Pick jobs'} onClose={() => (active ? store.openPickJob(null) : onClose())}>
      {!active && (
        <div className="drawer-section">
          {!jobs.length && <p className="muted">No pick jobs for {warehouseCode}. Switch warehouse to see jobs for W01, W02 or W05.</p>}
          {jobs.map((view) => (
            <button type="button" className="card-row card-link" key={view.job.id} onClick={() => store.openPickJob(view.job.id)}>
              <div className="card-row-head">
                <b className="mono">{view.job.pickJobNumber}</b>
                <Badge tone={view.job.pickJobStatus === 'COMPLETED' ? 'ok' : 'info'}>{humanize(view.job.pickJobStatus)}</Badge>
              </div>
              <div className="card-row-meta">
                <span>{view.items.length} lines</span>
                <span>{view.job.priority === 'URGENT' ? 'Urgent' : 'Normal'}</span>
              </div>
              <div className="muted clamp">{view.job.remark}</div>
            </button>
          ))}
          <p className="muted small">Select a job to draw its pick route in 3D.</p>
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
            <p className="muted small">{active.job.remark}</p>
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
                <p className="route-saving">
                  {routePlan.savingRatio > 0.005 ? `2-opt route saves ${(routePlan.savingRatio * 100).toFixed(0)}% (${meters(routePlan.sheet.length - routePlan.optimized.length)})` : 'Sheet order is already optimal for this job.'}
                </p>
                <button type="button" className="btn" onClick={() => store.requestRoute()}>
                  Fit route in view
                </button>
              </>
            ) : (
              <p className="muted">No stop bins from this job could be located on the {warehouseCode} floor plan.</p>
            )}
            {routePlan && routePlan.unresolvedItems.length > 0 && <p className="muted small">{routePlan.unresolvedItems.length} line(s) have no bin on this floor plan.</p>}
          </div>

          <div className="drawer-section">
            <h3>Pick lines ({active.items.length})</h3>
            {active.items.map((item) => {
              const visit = routePlan ? routePlan[routeStrategy].order.findIndex((stopIndex) => routePlan.stops[stopIndex].item.id === item.id) : -1;
              const bin = item.actualWarehouseSpace ?? item.suggestedWarehouseSpace;
              return (
                <button type="button" className="card-row card-link" key={item.id} onClick={() => bin && store.selectBin(bin.id, { fly: true })}>
                  <div className="card-row-head">
                    <b className="mono">
                      {visit >= 0 && <span className="stop-no">{visit + 1}</span>}
                      {item.tagNumber}
                    </b>
                    <Badge tone={pickStatusTone(item.pickItemStatus)}>{PICK_ITEM_STATUS_LABEL[item.pickItemStatus]}</Badge>
                  </div>
                  <div className="muted clamp">
                    {item.materialItem.stockNumber} · {item.materialItem.stockCode}
                  </div>
                  <div className="card-row-meta">
                    <span>
                      {formatQuantity(item.pickedQuantity)} / {formatQuantity(item.plannedQuantity)} {item.materialItem.unitOfMeasurement}
                    </span>
                    <span className="mono">{bin?.code ?? '—'}</span>
                  </div>
                  <div className="muted">
                    → {item.receivingStorageLocation.code} {item.receivingStorageLocation.name}
                    {item.productionBatch ? ` · ${item.productionBatch.batchNumber}` : ''}
                  </div>
                </button>
              );
            })}
          </div>
        </>
      )}
    </DrawerShell>
  );
}
