'use client';

import type { ReactElement } from 'react';
import { useState } from 'react';
import { warehouseDataset } from '../domain/dataset';
import type { WarehouseCode } from '../domain/types';
import { formatDateTime, humanize, pluralize } from '../domain/warehouseAnalytics';
import { useWarehouseState, useWarehouseStoreInstance } from '../domain/warehouseStore';
import { Badge } from './LevelDetailDrawer';
import { activityTone, DispatchDeliveryDrawer } from './DispatchDeliveryDrawer';

/** Stage 4 warehouse dispatches (`WD-*`) and Stage 5 internal deliveries (`IDV-*`) with a detail drawer. */
export function DispatchesTableView({ warehouseCode }: { warehouseCode: WarehouseCode | null }): ReactElement {
  const store = useWarehouseStoreInstance();
  const selectedDispatchId = useWarehouseState((state) => state.selectedDispatchId);
  const selectedDeliveryId = useWarehouseState((state) => state.selectedDeliveryId);
  const [tab, setTab] = useState<'dispatches' | 'deliveries'>('dispatches');
  const activeTab = selectedDeliveryId ? 'deliveries' : selectedDispatchId ? 'dispatches' : tab;

  const dispatches = warehouseDataset.dispatches.filter((view) => !warehouseCode || view.warehouseCode === warehouseCode);
  const deliveries = warehouseDataset.deliveries.filter((view) => !warehouseCode || view.warehouseCodes.includes(warehouseCode));

  return (
    <>
      <section className={`view-panel glass${selectedDispatchId || selectedDeliveryId ? ' has-drawer' : ''}`}>
        <header className="view-head">
          <div>
            <div className="eyebrow">Dispatches &amp; logistics</div>
            <h2>
              {warehouseCode ?? 'All warehouses'} · {pluralize(dispatches.length, 'dispatch', 'dispatches')} · {pluralize(deliveries.length, 'delivery', 'deliveries')}
            </h2>
          </div>
          <div className="seg" role="group" aria-label="Table">
            <button type="button" className={activeTab === 'dispatches' ? 'is-on' : ''} onClick={() => setTab('dispatches')}>
              Dispatches (WD)
            </button>
            <button type="button" className={activeTab === 'deliveries' ? 'is-on' : ''} onClick={() => setTab('deliveries')}>
              Internal deliveries (IDV)
            </button>
          </div>
        </header>
        <div className="tbl-wrap">
          {activeTab === 'dispatches' ? (
            <table className="tbl">
              <thead>
                <tr>
                  <th>Dispatch</th>
                  <th>Mode</th>
                  <th>Status</th>
                  <th>From</th>
                  <th>To shop floor</th>
                  <th className="num">Items</th>
                  <th className="num">Pkg</th>
                  <th>Dispatched</th>
                </tr>
              </thead>
              <tbody>
                {dispatches.map((view) => (
                  <tr key={view.dispatch.id} className={`is-click${selectedDispatchId === view.dispatch.id ? ' is-on' : ''}`} onClick={() => store.openDispatch(view.dispatch.id)}>
                    <td className="mono">{view.dispatch.warehouseDispatchNumber}</td>
                    <td>
                      <Badge tone={view.dispatch.dispatchMode === 'INTEGRATED' ? 'info' : 'violet'}>{humanize(view.dispatch.dispatchMode)}</Badge>
                    </td>
                    <td>
                      <Badge tone={activityTone(view.dispatch.activityStatus)}>{humanize(view.dispatch.activityStatus)}</Badge>
                    </td>
                    <td className="mono">{view.warehouseCode ?? view.dispatch.sendingStorageLocation.code}</td>
                    <td className="clamp-cell">
                      <span className="mono">{view.dispatch.receivingStorageLocation.code}</span> {view.dispatch.receivingStorageLocation.name}
                    </td>
                    <td className="num">{view.items.length}</td>
                    <td className="num">{view.dispatch.packageCount ?? '—'}</td>
                    <td>{formatDateTime(view.dispatch.dispatchedAt)}</td>
                  </tr>
                ))}
                {!dispatches.length && (
                  <tr>
                    <td colSpan={8} className="empty-cell">
                      No dispatches for this warehouse.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          ) : (
            <table className="tbl">
              <thead>
                <tr>
                  <th>Delivery</th>
                  <th>Mode</th>
                  <th>Status</th>
                  <th>Carrier</th>
                  <th>Vehicle</th>
                  <th className="num">Handovers</th>
                  <th>Started</th>
                  <th>Completed</th>
                </tr>
              </thead>
              <tbody>
                {deliveries.map((view) => (
                  <tr key={view.delivery.id} className={`is-click${selectedDeliveryId === view.delivery.id ? ' is-on' : ''}`} onClick={() => store.openDelivery(view.delivery.id)}>
                    <td className="mono">{view.delivery.internalDeliveryNumber}</td>
                    <td>{humanize(view.delivery.deliveryMode)}</td>
                    <td>
                      <Badge tone={activityTone(view.delivery.deliveryStatus)}>{humanize(view.delivery.deliveryStatus)}</Badge>
                    </td>
                    <td className="clamp-cell">{view.delivery.carrierName}</td>
                    <td className="mono">{view.delivery.vehicleNumber ?? '—'}</td>
                    <td className="num">{view.handovers.length}</td>
                    <td>{formatDateTime(view.delivery.startedAt)}</td>
                    <td>{formatDateTime(view.delivery.completedAt)}</td>
                  </tr>
                ))}
                {!deliveries.length && (
                  <tr>
                    <td colSpan={8} className="empty-cell">
                      No internal deliveries for this warehouse.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          )}
        </div>
      </section>
      <DispatchDeliveryDrawer dispatchId={selectedDispatchId} deliveryId={selectedDeliveryId} />
    </>
  );
}
