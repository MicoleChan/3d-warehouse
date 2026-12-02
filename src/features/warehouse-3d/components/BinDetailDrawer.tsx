'use client';

import type { ReactElement, ReactNode } from 'react';
import { warehouseDataset } from '../domain/dataset';
import { getBinStock, formatDateTime, formatQuantity, humanize, PICK_ITEM_STATUS_LABEL, QUALITY_GRADE_LABEL, STOCK_STATUS_COLOR, STOCK_STATUS_LABEL } from '../domain/warehouseAnalytics';
import { useWarehouseStoreInstance } from '../domain/warehouseStore';

export type BadgeTone = 'neutral' | 'info' | 'ok' | 'warn' | 'crit' | 'violet';

export function Badge({ tone = 'neutral', children }: { tone?: BadgeTone; children: ReactNode }): ReactElement {
  return <span className={`badge-chip tone-${tone}`}>{children}</span>;
}

export function DrawerShell({ title, eyebrow, onClose, children }: { title: string; eyebrow: string; onClose: () => void; children: ReactNode }): ReactElement {
  return (
    <aside className="drawer glass" aria-label={title}>
      <header className="drawer-head">
        <div>
          <div className="eyebrow">{eyebrow}</div>
          <h2>{title}</h2>
        </div>
        <button type="button" className="icon-btn" aria-label="Close" onClick={onClose}>
          ×
        </button>
      </header>
      <div className="drawer-body">{children}</div>
    </aside>
  );
}

export function Field({ label, value, mono = false }: { label: string; value: ReactNode; mono?: boolean }): ReactElement {
  return (
    <div className="field">
      <span>{label}</span>
      <b className={mono ? 'mono' : undefined}>{value}</b>
    </div>
  );
}

export const gradeTone = (grade: string): BadgeTone => (grade === 'GOOD' || grade === 'BRAND_NEW' ? 'ok' : grade === 'RUINED' ? 'crit' : 'warn');
export const pickStatusTone = (status: string): BadgeTone =>
  status === 'DISPATCHED' ? 'ok' : status === 'PLANNED' ? 'neutral' : status === 'CANCELLED' ? 'crit' : 'info';

/** Selected bin: master-data path, every ledger balance (lot / grade / on-hand / reserved / available) and linked pick lines. */
export function BinDetailDrawer({ spaceId }: { spaceId: string }): ReactElement {
  const store = useWarehouseStoreInstance();
  const space = warehouseDataset.spaceById.get(spaceId);
  const stock = getBinStock(spaceId);
  const rack = space?.parentWarehouseSpaceId ? warehouseDataset.spaceById.get(space.parentWarehouseSpaceId) : undefined;
  const warehouseCode = warehouseDataset.warehouseCodeBySpaceId.get(spaceId);

  return (
    <DrawerShell eyebrow={`${warehouseCode ?? ''} · Bin inspector`} title={space?.code ?? 'Unknown bin'} onClose={() => store.selectBin(null)}>
      <div className="drawer-section">
        <div className="field-grid">
          <Field label="Full path" value={space?.fullPath ?? '—'} />
          <Field label="Space type" value={space ? humanize(space.spaceType) : '—'} />
          <Field label="Rack" value={rack?.code ?? '—'} mono />
          <Field
            label="Status"
            value={
              <span className="status-dot-line">
                <i style={{ background: STOCK_STATUS_COLOR[stock.status] }} />
                {STOCK_STATUS_LABEL[stock.status]}
              </span>
            }
          />
        </div>
      </div>

      <div className="drawer-section">
        <h3>Quantities</h3>
        <div className="qty-row">
          <div>
            <span>On hand</span>
            <b>{formatQuantity(stock.quantity)}</b>
          </div>
          <div>
            <span>Reserved</span>
            <b>{formatQuantity(stock.reservedQuantity)}</b>
          </div>
          <div>
            <span>Available</span>
            <b>{formatQuantity(stock.availableQuantity)}</b>
          </div>
          <em>{stock.unitOfMeasurement ?? ''}</em>
        </div>
      </div>

      <div className="drawer-section">
        <h3>Ledger balances ({stock.balances.length})</h3>
        {!stock.balances.length && <p className="muted">This bin is empty.</p>}
        {stock.balances.map((balance) => {
          const material = warehouseDataset.materialItemById.get(balance.materialItemId);
          return (
            <div className="card-row" key={balance.id}>
              <div className="card-row-head">
                <b className="mono">{material?.stockNumber ?? balance.materialItemId}</b>
                <Badge tone={gradeTone(balance.qualityGrade)}>{QUALITY_GRADE_LABEL[balance.qualityGrade]}</Badge>
              </div>
              <div className="muted clamp">{material?.stockCode}</div>
              <div className="card-row-meta">
                <span>
                  Lot <b className="mono">{balance.lotNumber}</b>
                </span>
                <span>
                  {formatQuantity(balance.quantity)} / {formatQuantity(balance.reservedQuantity)} / {formatQuantity(Math.max(0, balance.quantity - balance.reservedQuantity))} {balance.unitOfMeasurement}
                </span>
              </div>
              {balance.lastInDate && <div className="muted">Last in {balance.lastInDate}</div>}
            </div>
          );
        })}
      </div>

      <div className="drawer-section">
        <h3>Pick job lines ({stock.pickItems.length})</h3>
        {!stock.pickItems.length && <p className="muted">No pick job targets this bin.</p>}
        {stock.pickItems.map((item) => {
          const job = warehouseDataset.pickJobs.find((view) => view.job.id === item.warehousePickJobId);
          return (
            <button type="button" className="card-row card-link" key={item.id} onClick={() => store.openPickJob(item.warehousePickJobId)}>
              <div className="card-row-head">
                <b className="mono">{item.tagNumber}</b>
                <Badge tone={pickStatusTone(item.pickItemStatus)}>{PICK_ITEM_STATUS_LABEL[item.pickItemStatus]}</Badge>
              </div>
              <div className="card-row-meta">
                <span>{job?.job.pickJobNumber}</span>
                <span>
                  {formatQuantity(item.pickedQuantity)} / {formatQuantity(item.plannedQuantity)} {item.materialItem.unitOfMeasurement}
                </span>
              </div>
              <div className="muted">
                Batch {item.productionBatch?.batchNumber ?? '—'} · {item.pickedAt ? formatDateTime(item.pickedAt) : 'not picked'}
              </div>
            </button>
          );
        })}
      </div>
    </DrawerShell>
  );
}
