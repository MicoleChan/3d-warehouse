import type {
  ActivityOperation,
  Currency,
  DemandOriginType,
  DiscrepancyResolution,
  HandoverActivityStatus,
  HandoverMode,
  Priority,
  ProductStructuralSection,
  ProductWorkflowStatus,
  RequisitionStatus,
  UnitOfMeasurement
} from './enums';

// ============================================================================
// 基础实体与通用值对象（对齐 ontology/mantis/common.tsp）
// ============================================================================

export interface BaseEntity {
  id: string;
  tenantId: string;
  createdBy?: string | null;
  createdAt?: string | null;
  updatedBy?: string | null;
  updatedAt?: string | null;
}

export interface Address {
  region: string;
  area: string;
  district: string;
  line1?: string | null;
  line2?: string | null;
}

export interface Phone {
  countryDialCode: string;
  areaCode?: string | null;
  phoneNumber: string;
  extension?: string | null;
}

export interface PersonName {
  firstName?: string | null;
  lastName?: string | null;
}

export interface LocalizedText {
  locale: 'zh-CN' | 'zh-HK' | 'en-US' | 'fr-FR' | 'it-IT' | 'ja-JP';
  text: string;
}

export interface SettlementCurrency {
  currency: Currency;
  isDefault: boolean;
}

export interface Attachment {
  id: string;
  type: string;
  name: string;
  attachmentPath: string;
  size: number;
  mimeType: string;
}

export interface TitleCompany {
  code: string;
  name: string;
}

export type PartyType = 'VENDOR' | 'CUSTOMER' | 'EXTERNAL_PARTY' | 'ORGANIZATION';

export interface Party {
  code?: string | null;
  name: string;
  partyType: PartyType;
  id?: string | null;
}

export interface StatusLog {
  operatedAt: string;
  operatedBy: string;
  documentStatus?: string | null;
  businessStatus?: string | null;
}

// ============================================================================
// 产品目录与存货目录快照值对象（GDC-008）
// ============================================================================

export interface ColorDetailItem {
  structuralSection: ProductStructuralSection;
  description: string;
}

export interface WorkflowLogItem {
  status: ProductWorkflowStatus;
  action: string;
  operatedBy: string;
  operatedAt: string;
  rejectReason?: string | null;
}

export interface MaterialItemReference {
  id: string;
  stockNumber: string;
  stockCode: string;
  unitOfMeasurement: UnitOfMeasurement;
  size?: string | null;
}

// ============================================================================
// 仓储与制造域快照值对象
// ============================================================================

export interface WarehouseSpaceReference {
  id: string;
  code: string;
  fullPath: string;
}

export interface StorageLocationReference {
  id: string;
  code: string;
  name: string;
}

export interface ProductionBatchReference {
  id: string;
  batchNumber: string;
  modelNumber: string;
  modelId: string;
}

export interface SalesLotReference {
  id: string;
  lotNumber: string;
  salesOrderId?: string | null;
  salesOrderNumber?: string | null;
  customerCode?: string | null;
  customerName?: string | null;
}

export interface WipStockReference {
  id: string;
  wipNumber: string;
  structuralCompositionCode: string;
  submittingShopFloor: StorageLocationReference;
}

// ============================================================================
// 物流活动通用值对象与三段式字段组（Mixins）
// ============================================================================

export interface ActivityEventLog {
  operatedAt: string;
  operatedBy: string;
  operation: ActivityOperation;
  remark?: string | null;
}

export interface DemandOrigin {
  originType: DemandOriginType;
  sourceNumber: string;
  lineNumber?: number | null;
  sourceId?: string | null;
  sourceLineId?: string | null;
  modelId?: string | null;
  productionBatchId?: string | null;
}

export interface HandoverDispatchFields {
  dispatchedAt?: string | null;
  dispatchedBy?: string | null;
  handoverMode: HandoverMode;
  packageCount?: number | null;
  grossWeight?: number | null;
  grossWeightUnit?: UnitOfMeasurement | null;
  remark?: string | null;
}

export interface HandoverReceiptFields {
  receivedAt?: string | null;
  receivedBy?: string | null;
  receivedPackageCount?: number | null;
  receivedGrossWeight?: number | null;
  verifiedAt?: string | null;
  verifiedBy?: string | null;
  receiptRemark?: string | null;
}

export interface HandoverLifecycleFields {
  activityStatus: HandoverActivityStatus;
  eventLogs?: ActivityEventLog[] | null;
}

export interface HandoverItemReceiptFields {
  receivedQuantity?: number | null;
  verifiedQuantity?: number | null;
  discrepancyResolution?: DiscrepancyResolution | null;
  discrepancyRemark?: string | null;
}

export interface RequisitionSubmissionFields {
  submittedAt?: string | null;
  submittedBy?: string | null;
  priority: Priority;
  scheduledArrivalDate?: string | null;
  requiredAt?: string | null;
  remark?: string | null;
}

export interface RequisitionAcceptanceFields {
  acceptedAt?: string | null;
  acceptedBy?: string | null;
}

export interface RequisitionLifecycleFields {
  requisitionStatus: RequisitionStatus;
  eventLogs?: ActivityEventLog[] | null;
}

export interface RequisitionItemClosingFields {
  closedQuantity: number;
  closeReason?: string | null;
}
