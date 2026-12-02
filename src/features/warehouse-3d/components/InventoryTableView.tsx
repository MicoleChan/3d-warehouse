'use client';

import type { ReactElement } from 'react';
import { useMemo } from 'react';
import { warehouseDataset } from '../domain/dataset';
import type { QualityGrade, WarehouseCode } from '../domain/types';
import { formatQuantity, QUALITY_GRADE_LABEL } from '../domain/warehouseAnalytics';
import { useWarehouseState, useWarehouseStoreInstance } from '../domain/warehouseStore';
import { Badge, gradeTone } from './BinDetailDrawer';

/** Tabular inventory ledger filtered by warehouse, quality grade and reservation. */
export function InventoryTableView({ warehouseCode }: { warehouseCode: WarehouseCode | null }): ReactElement {
  const store = useWarehouseStoreInstance();
  const filters = useWarehouseState((state) => state.filters);
  const rows = useMemo(() => {
    const needle = filters.query.trim().toLowerCase();
    return warehouseDataset.balances
      .map((balance) => {
        const material = warehouseDataset.materialItemById.get(balance.materialItemId);
        const space = balance.warehouseSpaceId ? warehouseDataset.spaceById.get(balance.warehouseSpaceId) : undefined;
        const code = balance.warehouseSpaceId ? warehouseDataset.warehouseCodeBySpaceId.get(balance.warehouseSpaceId) : undefined;
        return { balance, material, space, code };
      })
      .filter(({ balance, material, space, code }) => {
        if (warehouseCode && code !== warehouseCode) return false;
        if (filters.grade !== 'ALL' && balance.qualityGrade !== filters.grade) return false;
        if (filters.onlyReserved && balance.reservedQuantity <= 0) return false;
        if (!needle) return true;
        return [material?.stockNumber, material?.stockCode, balance.lotNumber, space?.code].some((value) => value?.toLowerCase().includes(needle));
      });
  }, [filters, warehouseCode]);

  return (
    <section className="view-panel glass">
      <header className="view-head">
        <div>
          <div className="eyebrow">Inventory ledger</div>
          <h2>{warehouseCode ?? 'All warehouses'} · {rows.length} balances</h2>
        </div>
        <div className="view-filters">
          <input className="field-input" placeholder="Filter stock number, lot, bin…" value={filters.query} onChange={(event) => store.setFilters({ query: event.target.value })} />
          <select className="field-input" value={filters.grade} onChange={(event) => store.setFilters({ grade: event.target.value as QualityGrade | 'ALL' })}>
            <option value="ALL">All grades</option>
            {(Object.keys(QUALITY_GRADE_LABEL) as QualityGrade[]).map((grade) => (
              <option key={grade} value={grade}>
                {QUALITY_GRADE_LABEL[grade]}
              </option>
            ))}
          </select>
          <label className="check">
            <input type="checkbox" checked={filters.onlyReserved} onChange={(event) => store.setFilters({ onlyReserved: event.target.checked })} />
            Reserved only
          </label>
        </div>
      </header>
      <div className="tbl-wrap">
        <table className="tbl">
          <thead>
            <tr>
              <th>WH</th>
              <th>Bin</th>
              <th>Stock number</th>
              <th>Description</th>
              <th>Lot</th>
              <th>Grade</th>
              <th className="num">On hand</th>
              <th className="num">Reserved</th>
              <th className="num">Available</th>
              <th>UoM</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ balance, material, space, code }) => (
              <tr key={balance.id} className="is-click" onClick={() => balance.warehouseSpaceId && store.selectBin(balance.warehouseSpaceId, { fly: true })}>
                <td>{code}</td>
                <td className="mono">{space?.code}</td>
                <td className="mono">{material?.stockNumber}</td>
                <td className="clamp-cell">{material?.stockCode}</td>
                <td className="mono">{balance.lotNumber}</td>
                <td>
                  <Badge tone={gradeTone(balance.qualityGrade)}>{QUALITY_GRADE_LABEL[balance.qualityGrade]}</Badge>
                </td>
                <td className="num">{formatQuantity(balance.quantity)}</td>
                <td className="num">{formatQuantity(balance.reservedQuantity)}</td>
                <td className="num">{formatQuantity(Math.max(0, balance.quantity - balance.reservedQuantity))}</td>
                <td>{balance.unitOfMeasurement}</td>
              </tr>
            ))}
            {!rows.length && (
              <tr>
                <td colSpan={10} className="empty-cell">
                  {warehouseCode === 'W06' ? 'W06 has no ledger balances in the mock dataset — its racks and bins are all empty.' : 'No balances match the current filters.'}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
