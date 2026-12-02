'use client';

import type { ReactElement } from 'react';
import { useState } from 'react';
import { warehouseDataset } from '../domain/dataset';
import type { WarehouseCode } from '../domain/types';
import { formatDateTime, formatQuantity, humanize, PICK_ITEM_STATUS_LABEL } from '../domain/warehouseAnalytics';
import { useWarehouseStoreInstance } from '../domain/warehouseStore';
import { Badge, pickStatusTone } from './BinDetailDrawer';

/** Pick jobs (`PKJ-*`) with their tag lines (`TAG-*`). Opening a job jumps to its warehouse and draws the 3D route. */
export function PickJobsTableView({ warehouseCode }: { warehouseCode: WarehouseCode | null }): ReactElement {
  const store = useWarehouseStoreInstance();
  const jobs = warehouseDataset.pickJobs.filter((view) => !warehouseCode || view.warehouseCode === warehouseCode);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const expanded = jobs.find((view) => view.job.id === expandedId) ?? jobs[0];

  return (
    <section className="view-panel glass">
      <header className="view-head">
        <div>
          <div className="eyebrow">Stage 3 · Warehouse pick jobs</div>
          <h2>
            {warehouseCode ?? 'All warehouses'} · {jobs.length} jobs
          </h2>
        </div>
        {expanded && (
          <button type="button" className="btn btn-primary" onClick={() => store.openPickJob(expanded.job.id)}>
            Show {expanded.job.pickJobNumber} route in 3D
          </button>
        )}
      </header>
      <div className="tbl-wrap">
        <table className="tbl">
          <thead>
            <tr>
              <th>Pick job</th>
              <th>WH</th>
              <th>Status</th>
              <th>Priority</th>
              <th className="num">Lines</th>
              <th>Assigned</th>
              <th>Required</th>
              <th>Remark</th>
            </tr>
          </thead>
          <tbody>
            {jobs.map((view) => (
              <tr key={view.job.id} className={`is-click${expanded?.job.id === view.job.id ? ' is-on' : ''}`} onClick={() => setExpandedId(view.job.id)} onDoubleClick={() => store.openPickJob(view.job.id)}>
                <td className="mono">{view.job.pickJobNumber}</td>
                <td>{view.warehouseCode}</td>
                <td>
                  <Badge tone={view.job.pickJobStatus === 'COMPLETED' ? 'ok' : 'info'}>{humanize(view.job.pickJobStatus)}</Badge>
                </td>
                <td>{view.job.priority === 'URGENT' ? 'Urgent' : 'Normal'}</td>
                <td className="num">{view.items.length}</td>
                <td>{formatDateTime(view.job.assignedAt)}</td>
                <td>{formatDateTime(view.job.requiredAt)}</td>
                <td className="clamp-cell">{view.job.remark}</td>
              </tr>
            ))}
            {!jobs.length && (
              <tr>
                <td colSpan={8} className="empty-cell">
                  No pick jobs in this warehouse.
                </td>
              </tr>
            )}
          </tbody>
        </table>
        {expanded && (
          <>
            <h3 className="tbl-sub">
              {expanded.job.pickJobNumber} · tag lines ({expanded.items.length})
            </h3>
            <table className="tbl">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Tag number</th>
                  <th>Stock number</th>
                  <th>Bin</th>
                  <th>Status</th>
                  <th className="num">Planned</th>
                  <th className="num">Picked</th>
                  <th>To</th>
                  <th>Batch</th>
                </tr>
              </thead>
              <tbody>
                {expanded.items.map((item) => {
                  const bin = item.actualWarehouseSpace ?? item.suggestedWarehouseSpace;
                  return (
                    <tr key={item.id} className="is-click" onClick={() => bin && store.selectBin(bin.id, { fly: true })}>
                      <td>{item.lineNumber}</td>
                      <td className="mono">{item.tagNumber}</td>
                      <td className="mono">{item.materialItem.stockNumber}</td>
                      <td className="mono">{bin?.code}</td>
                      <td>
                        <Badge tone={pickStatusTone(item.pickItemStatus)}>{PICK_ITEM_STATUS_LABEL[item.pickItemStatus]}</Badge>
                      </td>
                      <td className="num">{formatQuantity(item.plannedQuantity)}</td>
                      <td className="num">{formatQuantity(item.pickedQuantity)}</td>
                      <td className="mono">{item.receivingStorageLocation.code}</td>
                      <td className="mono">{item.productionBatch?.batchNumber ?? '—'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </>
        )}
      </div>
    </section>
  );
}
