'use client';

import type { ReactElement, ReactNode } from 'react';
import { warehouseDataset } from '../domain/dataset';
import type { StockStatus } from '../domain/types';
import { getLevelStock, formatDateTime, formatQuantity, PICK_ITEM_STATUS_LABEL, QUALITY_GRADE_LABEL, STOCK_STATUS_COLOR, STOCK_STATUS_LABEL } from '../domain/warehouseAnalytics';
import { getWarehouseLayout } from '../domain/warehouseLayout';
import { useWarehouseStoreInstance } from '../domain/warehouseStore';

export type BadgeTone = 'neutral' | 'info' | 'ok' | 'warn' | 'crit' | 'violet' | 'urgent';

export function Badge({ tone = 'neutral', children }: { tone?: BadgeTone; children: ReactNode }): ReactElement {
  return <span className={`badge-chip ${tone === 'urgent' ? 'badge-urgent' : `tone-${tone}`}`}>{children}</span>;
}

export function DrawerShell({
  title,
  titleBadge,
  eyebrow,
  onBack,
  headerActions,
  onClose,
  children,
}: {
  title: string;
  titleBadge?: ReactNode;
  eyebrow?: string;
  onBack?: () => void;
  headerActions?: ReactNode;
  onClose: () => void;
  children: ReactNode;
}): ReactElement {
  return (
    <aside className="drawer glass" aria-label={title}>
      <header className="drawer-head">
        <div className="drawer-head-main">
          {onBack && (
            <button type="button" className="icon-btn" aria-label="Back to pick jobs" title="All pick jobs" onClick={onBack}>
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="m15 18-6-6 6-6" />
              </svg>
            </button>
          )}
          <div className="drawer-title-group">
            {eyebrow && <div className="eyebrow">{eyebrow}</div>}
            <div className="drawer-title-row">
              <h2>{title}</h2>
              {titleBadge}
            </div>
          </div>
        </div>
        <div className="drawer-head-actions">
          {headerActions}
          <button type="button" className="icon-btn" aria-label="Close" onClick={onClose}>
            ×
          </button>
        </div>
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
const stockStatusTone = (status: StockStatus): BadgeTone =>
  status === 'healthy' ? 'ok' : status === 'low' ? 'warn' : status === 'reserved' ? 'violet' : 'neutral';

/** Selected level: master-data path, every ledger balance (lot / grade / on-hand / reserved / available) and linked pick lines. */
export function LevelDetailDrawer({ spaceId }: { spaceId: string }): ReactElement {
  const store = useWarehouseStoreInstance();
  const space = warehouseDataset.spaceById.get(spaceId);
  const stock = getLevelStock(spaceId);
  const parentSpace = space?.parentWarehouseSpaceId ? warehouseDataset.spaceById.get(space.parentWarehouseSpaceId) : undefined;
  const rack = parentSpace?.spaceType === 'RACK' ? parentSpace : undefined;
  const warehouseCode = warehouseDataset.warehouseCodeBySpaceId.get(spaceId);
  const layoutRack = warehouseCode && rack ? getWarehouseLayout(warehouseCode).rackBySpaceId.get(rack.id) : undefined;
  const siblingLevels = layoutRack?.levels ?? [];

  const isFloorSpot = space?.spaceType === 'FLOOR_SPOT';

  return (
    <DrawerShell
      title={space?.code ?? (isFloorSpot ? 'Unknown floor spot' : 'Unknown level')}
      titleBadge={<Badge tone={stockStatusTone(stock.status)}>{STOCK_STATUS_LABEL[stock.status]}</Badge>}
      onClose={() => store.closeDrawer()}
    >

      {siblingLevels.length > 1 && (
        <div className="drawer-section">
          <h3>Rack levels ({siblingLevels.length})</h3>
          <div className="level-grid">
            {siblingLevels.map((level) => {
              const levelLabel = level.code.split('.').pop() ?? level.code;
              const levelStock = getLevelStock(level.spaceId);
              const isSelected = level.spaceId === spaceId;
              return (
                <button
                  type="button"
                  key={level.spaceId}
                  className={`level-chip mono${isSelected ? ' is-on' : ''}${levelStock.quantity > 0 ? ' has-stock' : ''}`}
                  title={`${level.code}${levelStock.quantity > 0 ? ` · ${formatQuantity(levelStock.quantity)} ${levelStock.unitOfMeasurement ?? ''}` : ' · empty'}`}
                  onClick={() => store.selectLevel(level.spaceId)}
                >
                  {levelStock.quantity > 0 && <i className="level-dot" style={{ background: STOCK_STATUS_COLOR[levelStock.status] }} />}
                  <span>{levelLabel}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div className="drawer-section">
        <h3>Quantities</h3>
        <div className="qty-row">
          <div className="qty-card">
            <span>In stock</span>
            <div className="qty-val">
              <b>{formatQuantity(stock.quantity)}</b>
              {stock.unitOfMeasurement && <em>{stock.unitOfMeasurement}</em>}
            </div>
          </div>
          <div className="qty-card">
            <span>Reserved</span>
            <div className="qty-val">
              <b>{formatQuantity(stock.reservedQuantity)}</b>
              {stock.unitOfMeasurement && <em>{stock.unitOfMeasurement}</em>}
            </div>
          </div>
          <div className="qty-card">
            <span>Available</span>
            <div className="qty-val">
              <b>{formatQuantity(stock.availableQuantity)}</b>
              {stock.unitOfMeasurement && <em>{stock.unitOfMeasurement}</em>}
            </div>
          </div>
        </div>
      </div>

      <div className="drawer-section">
        <h3>Ledger balances ({stock.balances.length})</h3>
        {!stock.balances.length && (
          <p className="muted">{isFloorSpot ? 'This floor spot is empty.' : 'This level is empty.'}</p>
        )}
        {stock.balances.map((balance) => {
          const material = warehouseDataset.materialItemById.get(balance.materialItemId);
          return (
            <div className="card-row" key={balance.id}>
              <div className="card-row-head">
                <span className="card-title">
                  <span className="card-title-text">{material?.stockNumber ?? balance.materialItemId}</span>
                </span>
                <Badge tone={gradeTone(balance.qualityGrade)}>{QUALITY_GRADE_LABEL[balance.qualityGrade]}</Badge>
              </div>
              <div className="card-body">
                <div className="card-body-main">
                  <div className="card-primary clamp">{material?.stockCode}</div>
                </div>
                <span className="card-qty">
                  {formatQuantity(balance.quantity)} / {formatQuantity(balance.reservedQuantity)} / {formatQuantity(Math.max(0, balance.quantity - balance.reservedQuantity))} {balance.unitOfMeasurement}
                </span>
              </div>
              <div className="card-footer">
                <div className="card-footer-row">
                  <span className="card-meta-text">Lot {balance.lotNumber}</span>
                  {balance.lastInDate && <span className="card-meta-text">Last in {balance.lastInDate}</span>}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <div className="drawer-section">
        <h3>Pick items ({stock.pickItems.length})</h3>
        {!stock.pickItems.length && (
          <p className="muted">{isFloorSpot ? 'No pick job targets this floor spot.' : 'No pick job targets this level.'}</p>
        )}
        {stock.pickItems.map((item) => {
          const job = warehouseDataset.pickJobs.find((view) => view.job.id === item.warehousePickJobId);
          return (
            <div className="card-row" key={item.id}>
              <div className="card-row-head">
                <span className="card-title">
                  <span className="card-title-text">{item.tagNumber}</span>
                </span>
                <Badge tone={pickStatusTone(item.pickItemStatus)}>{PICK_ITEM_STATUS_LABEL[item.pickItemStatus]}</Badge>
              </div>
              <div className="card-body">
                <div className="card-body-main">
                  {job ? (
                    <button
                      type="button"
                      className="entity-link"
                      title={`Open ${job.job.pickJobNumber}`}
                      onClick={() => store.openPickJob(job.job.id)}
                    >
                      <span>{job.job.pickJobNumber}</span>
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="M7 17 17 7M9 7h8v8" />
                      </svg>
                    </button>
                  ) : (
                    <span className="card-meta-text">—</span>
                  )}
                </div>
                <span className="card-qty">
                  {formatQuantity(item.pickedQuantity)} / {formatQuantity(item.plannedQuantity)} {item.materialItem.unitOfMeasurement}
                </span>
              </div>
              <div className="card-footer">
                <div className="card-footer-row">
                  <span className="card-meta-text">Batch {item.productionBatch?.batchNumber ?? '—'}</span>
                  <span className="card-meta-text">{item.pickedAt ? formatDateTime(item.pickedAt) : 'Not picked'}</span>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </DrawerShell>
  );
}
