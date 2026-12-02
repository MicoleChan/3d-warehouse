'use client';

import type { ReactElement } from 'react';
import { warehouseDataset } from '../domain/dataset';
import { formatDateTime, formatQuantity, humanize, QUALITY_GRADE_LABEL } from '../domain/warehouseAnalytics';
import { useWarehouseStoreInstance } from '../domain/warehouseStore';
import { Badge, DrawerShell, Field, gradeTone } from './BinDetailDrawer';
import type { BadgeTone } from './BinDetailDrawer';

export const activityTone = (status: string): BadgeTone =>
  status === 'VERIFIED' || status === 'COMPLETED' || status === 'HANDED_OVER' ? 'ok' : status === 'CANCELLED' || status === 'EXCEPTION' ? 'crit' : status === 'DRAFT' || status === 'PLANNED' || status === 'PENDING_PICKUP' ? 'neutral' : 'info';

/** Stage 4 warehouse dispatch (`WD-*`) or Stage 5 internal delivery (`IDV-*`) details. */
export function DispatchDeliveryDrawer({ dispatchId, deliveryId }: { dispatchId: string | null; deliveryId: string | null }): ReactElement | null {
  const store = useWarehouseStoreInstance();
  const dispatchView = dispatchId ? warehouseDataset.dispatches.find((view) => view.dispatch.id === dispatchId) : undefined;
  const deliveryView = deliveryId ? warehouseDataset.deliveries.find((view) => view.delivery.id === deliveryId) : undefined;

  if (dispatchView) {
    const { dispatch, items, handovers, warehouseCode } = dispatchView;
    return (
      <DrawerShell eyebrow={`Stage 4 · ${warehouseCode ?? 'Warehouse'} dispatch`} title={dispatch.warehouseDispatchNumber} onClose={() => store.openDispatch(null)}>
        <div className="drawer-section">
          <div className="field-grid">
            <Field label="Mode" value={humanize(dispatch.dispatchMode)} />
            <Field label="Status" value={<Badge tone={activityTone(dispatch.activityStatus)}>{humanize(dispatch.activityStatus)}</Badge>} />
            <Field label="From" value={`${dispatch.sendingStorageLocation.code}${warehouseCode ? ' · ' + warehouseCode : ''}`} mono />
            <Field label="To shop floor" value={`${dispatch.receivingStorageLocation.code}`} mono />
            <Field label="Dispatched" value={formatDateTime(dispatch.dispatchedAt)} />
            <Field label="Packages" value={dispatch.packageCount ?? '—'} />
          </div>
          <p className="muted small">{dispatch.receivingStorageLocation.name} · {dispatch.remark}</p>
        </div>
        <div className="drawer-section">
          <h3>Lines ({items.length})</h3>
          {items.map((item) => (
            <button type="button" className="card-row card-link" key={item.id} onClick={() => item.sourceWarehouse && store.selectBin(item.sourceWarehouse.id, { fly: true })}>
              <div className="card-row-head">
                <b className="mono">{item.materialItem.stockNumber}</b>
                <Badge tone={gradeTone(item.qualityGrade)}>{QUALITY_GRADE_LABEL[item.qualityGrade]}</Badge>
              </div>
              <div className="muted clamp">{item.materialItem.stockCode}</div>
              <div className="card-row-meta">
                <span>
                  Lot <b className="mono">{item.lotNumber}</b>
                </span>
                <span>
                  {formatQuantity(item.quantity)} {item.materialItem.unitOfMeasurement}
                </span>
              </div>
            </button>
          ))}
        </div>
        {handovers.length > 0 && (
          <div className="drawer-section">
            <h3>Delivery handovers</h3>
            {handovers.map((handover) => (
              <button type="button" className="card-row card-link" key={handover.id} onClick={() => store.openDelivery(handover.internalDeliveryId)}>
                <div className="card-row-head">
                  <b className="mono">{warehouseDataset.deliveries.find((view) => view.delivery.id === handover.internalDeliveryId)?.delivery.internalDeliveryNumber}</b>
                  <Badge tone={activityTone(handover.handoverStatus)}>{humanize(handover.handoverStatus)}</Badge>
                </div>
                <div className="muted">
                  {handover.sendingStorageLocation.code} → {handover.receivingStorageLocation.code} · {handover.packageCount} pkg
                </div>
              </button>
            ))}
          </div>
        )}
        {dispatch.eventLogs && dispatch.eventLogs.length > 0 && (
          <div className="drawer-section">
            <h3>Event log</h3>
            <ul className="timeline">
              {dispatch.eventLogs.map((log) => (
                <li key={`${log.operation}-${log.operatedAt}`}>
                  <b>{humanize(log.operation)}</b>
                  <span>
                    {formatDateTime(log.operatedAt)} · {log.operatedBy}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </DrawerShell>
    );
  }

  if (deliveryView) {
    const { delivery, handovers } = deliveryView;
    return (
      <DrawerShell eyebrow="Stage 5 · Internal delivery" title={delivery.internalDeliveryNumber} onClose={() => store.openDelivery(null)}>
        <div className="drawer-section">
          <div className="field-grid">
            <Field label="Mode" value={humanize(delivery.deliveryMode)} />
            <Field label="Status" value={<Badge tone={activityTone(delivery.deliveryStatus)}>{humanize(delivery.deliveryStatus)}</Badge>} />
            <Field label="Carrier" value={delivery.carrierName} />
            <Field label="Vehicle" value={delivery.vehicleNumber ?? '—'} mono />
            <Field label="Started" value={formatDateTime(delivery.startedAt)} />
            <Field label="Completed" value={formatDateTime(delivery.completedAt)} />
          </div>
        </div>
        <div className="drawer-section">
          <h3>Handovers ({handovers.length})</h3>
          {handovers.map((handover) => (
            <button
              type="button"
              className="card-row card-link"
              key={handover.id}
              onClick={() => handover.warehouseDispatchId && store.openDispatch(handover.warehouseDispatchId)}
            >
              <div className="card-row-head">
                <b className="mono">
                  <span className="stop-no">{handover.sequence}</span>
                  {handover.activityNumber}
                </b>
                <Badge tone={activityTone(handover.handoverStatus)}>{humanize(handover.handoverStatus)}</Badge>
              </div>
              <div className="card-row-meta">
                <span>
                  {handover.sendingStorageLocation.code} → {handover.receivingStorageLocation.code}
                </span>
                <span>{handover.packageCount} pkg</span>
              </div>
              <div className="muted">
                Pickup #{handover.pickupSequence ?? '—'} · Delivery #{handover.deliverySequence ?? '—'} · {humanize(handover.activityType)}
              </div>
              {handover.exceptionRemark && <div className="muted">{handover.exceptionRemark}</div>}
            </button>
          ))}
        </div>
      </DrawerShell>
    );
  }
  return null;
}
