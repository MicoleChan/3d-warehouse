import type {
  AccessoryType,
  ApplicationType,
  AssemblyType,
  ColorFamily,
  ComponentApplication,
  Currency,
  DeliveryMeans,
  DiscrepancyResolution,
  Factory,
  FlowDirection,
  ForwardingDeliveryType,
  FrontCurvature,
  FrontStructure,
  HandoverStatus,
  InspectionPolicy,
  InternalDeliveryMode,
  InternalDeliveryStatus,
  IqcInspectionResult,
  MaterialClass,
  MaterialRequirementStatus,
  MaterialReturnType,
  MaterialTransferNature,
  OverDispatchNature,
  PairOrientation,
  PickItemStatus,
  PickJobStatus,
  PricingMethod,
  ProductStructuralSection,
  ProductWorkflowStatus,
  QualityGrade,
  QuantityFormat,
  RequisitionSupplySource,
  ReservationStatus,
  SalesAccessoryDemandType,
  SalesLotStatus,
  SalesOrderStatus,
  ScrapCalculationMode,
  SettlementMode,
  ShopFloorProcessType,
  StockActivityType,
  StorageLocationSubType,
  StorageLocationType,
  TransferMaterialType,
  UnitOfMeasurement,
  WarehouseDispatchMode,
  WarehouseSpaceType
} from './enums';
import type {
  ActivityEventLog,
  Attachment,
  BaseEntity,
  ColorDetailItem,
  DemandOrigin,
  HandoverDispatchFields,
  HandoverItemReceiptFields,
  HandoverLifecycleFields,
  HandoverReceiptFields,
  LocalizedText,
  MaterialItemReference,
  Party,
  ProductionBatchReference,
  RequisitionAcceptanceFields,
  RequisitionItemClosingFields,
  RequisitionLifecycleFields,
  RequisitionSubmissionFields,
  SalesLotReference,
  StorageLocationReference,
  TitleCompany,
  WarehouseSpaceReference,
  WipStockReference,
  WorkflowLogItem
} from './value-objects';

// ============================================================================
// 00: 产品、物料目录与库位主数据
// ============================================================================

export interface ProductCategory extends BaseEntity {
  prefixCode: string;
  code: string;
  nameZh: string;
  nameEn: string;
  factoryCode: Factory;
  isEffective: boolean;
}

export interface Model extends BaseEntity {
  modelNumber: string;
  applicationType: ApplicationType;
  frontStructure: FrontStructure;
  frontCurvature?: FrontCurvature | null;
  categoryId: string;
  workflowStatus: ProductWorkflowStatus;
  workflowLogs: WorkflowLogItem[];
  isEffective: boolean;
}

export interface ModelColor extends BaseEntity {
  colorCode: string;
  modelId: string;
  colorFamily?: ColorFamily | null;
  versionNumber: string;
  colorDetail: ColorDetailItem[];
  isEffective: boolean;
}

export interface ModelSize extends BaseEntity {
  sizeCode: string;
  modelId: string;
  rimSize: number;
  bridgeSize: number;
  templeSize: number;
  versionNumber: string;
  isEffective: boolean;
}

export interface ModelSku extends BaseEntity {
  skuCode: string;
  modelId: string;
  modelColorId: string;
  modelSizeId: string;
  netWeight?: number | null;
  netWeightUnit?: UnitOfMeasurement | null;
  isEffective: boolean;
}

export interface MaterialCategory extends BaseEntity {
  materialClass: MaterialClass;
  isKit: boolean;
  code: string;
  nameZh: string;
  nameEn: string;
  quantityFormat: QuantityFormat;
  isSizable: boolean;
}

export interface MaterialItem extends BaseEntity {
  materialCategoryId: string;
  stockNumber: string;
  stockCode: string;
  stockCodeEn?: string | null;
  isCodingComplete: boolean;
  unitOfMeasurement: UnitOfMeasurement;
  inspectionPolicy: InspectionPolicy;
  remark?: string | null;
  maintenanceFactoryCode: Factory;
  isEffective: boolean;
  accessoryType?: AccessoryType | null;
  pairOrientation?: PairOrientation | null;
  pairMemberUnit?: UnitOfMeasurement | null;
  size?: string | null;
}

export interface StorageLocation extends BaseEntity {
  code: string;
  name: string;
  localizedNames?: LocalizedText[] | null;
  locationType: StorageLocationType;
  locationSubType: StorageLocationSubType;
  isEffective: boolean;
  organizationId?: string | null;
  vendorId?: string | null;
}

export interface WarehouseSpace extends BaseEntity {
  code: string;
  name?: string | null;
  localizedNames?: LocalizedText[] | null;
  fullPath?: string | null;
  physicalAddress?: string | null;
  spaceType: WarehouseSpaceType;
  isStorageBin: boolean;
  isEffective: boolean;
  storageLocationId: string;
  parentWarehouseSpaceId?: string | null;
  allowedMaterialCategoryIds?: string[] | null;
}

export interface MaterialItemWarehouseSpaceAssignment extends BaseEntity {
  warehouseSpaceId: string;
  materialItemId: string;
}

// ============================================================================
// 01: Reference 制造参考与实时库位结存
// ============================================================================

export interface BillOfMaterial extends BaseEntity {
  versionNumber: string;
  isLatest: boolean;
  isEffective: boolean;
  lastUpdatedDate?: string | null;
  modelId: string;
}

export interface BillOfMaterialItem extends BaseEntity {
  lineNumber: number;
  structuralSection: ProductStructuralSection;
  functionalGroup?: string | null;
  perUnitQuantity: number;
  materialItem: MaterialItemReference;
  consumingShopFloor: StorageLocationReference;
  billOfMaterialId: string;
  modelColorId?: string | null;
}

export interface RoutingOperation extends BaseEntity {
  sequence: number;
  processType: ShopFloorProcessType;
  presetLagMinutes: number;
  shopFloor: StorageLocationReference;
  modelId: string;
}

export interface ProductionBatch extends BaseEntity {
  batchNumber: string;
  isEffective: boolean;
  modelId: string;
}

export interface ProductionBatchSkuItem extends BaseEntity {
  quantity: number;
  productionBatchId: string;
  modelSkuId: string;
}

export interface ProductionBatchSchedule extends BaseEntity {
  sequence: number;
  processType?: ShopFloorProcessType | null;
  plannedStartDate: string;
  plannedFinishDate?: string | null;
  shopFloor: StorageLocationReference;
  productionBatchId: string;
}

export interface WipInventory extends BaseEntity {
  wipNumber: string;
  structuralCompositionCode: string;
  quantity: number;
  reservedQuantity: number;
  submittingShopFloor: StorageLocationReference;
  currentStorageLocation: StorageLocationReference;
  modelId: string;
  modelColorId?: string | null;
  modelSkuId?: string | null;
}

export interface WipInventoryComponent extends BaseEntity {
  perWipQuantity: number;
  materialItem: MaterialItemReference;
  wipInventoryId: string;
}

export interface CustomMadeFormulation extends BaseEntity {
  schemeCode: string;
  baseQuantity: number;
  isDefault: boolean;
  isEffective: boolean;
  remark?: string | null;
  customMadeMaterialItemId: string;
}

export interface CustomMadeFormulationItem extends BaseEntity {
  perUnitQuantity: number;
  rawMaterialItem: MaterialItemReference;
  formulationId: string;
}

export interface InventoryLedgerBalance extends BaseEntity {
  lotNumber: string;
  qualityGrade: QualityGrade;
  quantity: number;
  reservedQuantity: number;
  unitOfMeasurement: UnitOfMeasurement;
  initialQuantity?: number | null;
  systemInitialDate?: string | null;
  firstInDate?: string | null;
  lastInDate?: string | null;
  lastOutDate?: string | null;
  storageLocationId: string;
  warehouseRootSpaceId?: string | null;
  warehouseSpaceId?: string | null;
  materialItemId: string;
}

// ============================================================================
// 01b: 销售订单与销售批次（ontology/mantis/sales-order.tsp）
// ============================================================================

export interface SalesOrder extends BaseEntity {
  orderNumber: string;
  orderDate: string;
  requestedDeliveryDate?: string | null;
  orderStatus: SalesOrderStatus;
  customerPurchaseOrderNumber?: string | null;
  customer: Party;
  titleCompany: TitleCompany;
  currency: Currency;
  pricingMethod?: PricingMethod | null;
  destination?: string | null;
  deliveryMeans?: DeliveryMeans | null;
  settlementMode?: SettlementMode | null;
  packingMethod?: string | null;
  totalQuantity: number;
  totalAmount: number;
  confirmedAt?: string | null;
  confirmedBy?: string | null;
  remark?: string | null;
  customerId: string;
  creditTermId?: string | null;
}

export interface SalesLot extends BaseEntity {
  lotNumber: string;
  lotStatus: SalesLotStatus;
  orderingPatternCode?: string | null;
  customerModelCode?: string | null;
  brandName?: string | null;
  requestedDeliveryDate?: string | null;
  openedAt?: string | null;
  remark?: string | null;
  salesOrderId: string;
  customerId: string;
  modelId: string;
}

export interface SalesLotSkuItem extends BaseEntity {
  lineNumber: number;
  customerSkuCode?: string | null;
  quantity: number;
  unitOfMeasurement: UnitOfMeasurement;
  unitPrice?: number | null;
  subtotalAmount?: number | null;
  salesLotId: string;
  modelSkuId: string;
}

export interface SalesLotAccessoryItem extends BaseEntity {
  lineNumber: number;
  demandType: SalesAccessoryDemandType;
  assemblyType?: AssemblyType | null;
  componentApplication?: ComponentApplication | null;
  displayName?: string | null;
  quantity: number;
  unitOfMeasurement: UnitOfMeasurement;
  materialItem?: MaterialItemReference | null;
  salesLotId: string;
  modelColorId?: string | null;
}

// ============================================================================
// 02: Stage 1 生产物料需求计算
// ============================================================================

export interface MaterialRequirement extends BaseEntity {
  requirementNumber: string;
  scrapCalculationMode: ScrapCalculationMode;
  salesLot?: SalesLotReference | null;
  productionBatch?: ProductionBatchReference | null;
  requirementStatus: MaterialRequirementStatus;
  confirmedAt?: string | null;
  confirmedBy?: string | null;
  remark?: string | null;
  modelId: string;
  billOfMaterialId: string;
}

export interface MaterialRequirementItem extends BaseEntity {
  lineNumber: number;
  structuralSection?: ProductStructuralSection | null;
  functionalGroup?: string | null;
  materialItem: MaterialItemReference;
  modelColorId?: string | null;
  groundUpOutputQuantity: number;
  wipResumingOutputQuantity: number;
  extraAssemblyOutputQuantity: number;
  outputQuantity: number;
  leftoverQuantity: number;
  demandQuantity: number;
  scrapRate: number;
  wipResumingScrapRate?: number | null;
  extraAssemblyScrapRate?: number | null;
  fixedScrapQuantity: number;
  inputQuantity: number;
  extraQuantity: number;
  totalQuantity: number;
  consumingShopFloor?: StorageLocationReference | null;
  scheduledArrivalDate?: string | null;
  closedQuantity: number;
  materialRequirementId: string;
  sourceBillOfMaterialItemId?: string | null;
  parentRequirementItemId?: string | null;
  appliedFormulationId?: string | null;
}

// ============================================================================
// 03: Stage 2 生产物料请领与库存预留
// ============================================================================

export interface ProductionMaterialRequisition
  extends
    BaseEntity,
    RequisitionSubmissionFields,
    RequisitionAcceptanceFields,
    RequisitionLifecycleFields {
  requisitionNumber: string;
  defaultSupplySource: RequisitionSupplySource;
  productionBatch: ProductionBatchReference;
  requesterParty: Party;
  supplyingStorageLocation?: StorageLocationReference | null;
  receivingStorageLocation: StorageLocationReference;
}

export interface ProductionMaterialRequisitionItem
  extends BaseEntity, RequisitionItemClosingFields {
  lineNumber: number;
  supplySource: RequisitionSupplySource;
  transferMaterialType: TransferMaterialType;
  transferNature: MaterialTransferNature;
  lotNumber?: string | null;
  qualityGrade: QualityGrade;
  quantity: number;
  scheduledArrivalDate?: string | null;
  materialItem?: MaterialItemReference | null;
  wipStock?: WipStockReference | null;
  productionBatch?: ProductionBatchReference | null;
  demandOrigin: DemandOrigin;
  productionMaterialRequisitionId: string;
  sourceMaterialRequirementItemId?: string | null;
}

export interface InventoryReservation extends BaseEntity {
  lotNumber?: string | null;
  qualityGrade: QualityGrade;
  reservedQuantity: number;
  fulfilledQuantity: number;
  reservationStatus: ReservationStatus;
  reservedAt: string;
  releasedAt?: string | null;
  productionBatch?: ProductionBatchReference | null;
  receivingStorageLocation: StorageLocationReference;
  storageLocationId: string;
  warehouseRootSpaceId?: string | null;
  warehouseSpaceId?: string | null;
  materialItemId: string;
  productionMaterialRequisitionItemId: string;
  inventoryLedgerBalanceId?: string | null;
}

// ============================================================================
// 04: Stage 3 仓库拣货作业
// ============================================================================

export interface WarehousePickJob extends BaseEntity {
  pickJobNumber: string;
  assignedAt?: string | null;
  assignedBy?: string | null;
  priority: 'NORMAL' | 'URGENT';
  requiredAt?: string | null;
  remark?: string | null;
  storageLocation: StorageLocationReference;
  warehouseZone: WarehouseSpaceReference;
  pickJobStatus: PickJobStatus;
  eventLogs?: ActivityEventLog[] | null;
}

export interface WarehousePickJobItem extends BaseEntity {
  lineNumber: number;
  tagNumber: string;
  printedAt?: string | null;
  pickedAt?: string | null;
  pickedBy?: string | null;
  lotNumber?: string | null;
  qualityGrade: QualityGrade;
  plannedQuantity: number;
  pickedQuantity: number;
  shortageReason?: string | null;
  dispatchZoneReceivedQuantity?: number | null;
  dispatchZoneVerifiedQuantity?: number | null;
  dispatchZoneVerifiedAt?: string | null;
  dispatchZoneVerifiedBy?: string | null;
  discrepancyResolution?: DiscrepancyResolution | null;
  pickItemStatus: PickItemStatus;
  materialItem: MaterialItemReference;
  suggestedWarehouseSpace?: WarehouseSpaceReference | null;
  actualWarehouseSpace?: WarehouseSpaceReference | null;
  receivingStorageLocation: StorageLocationReference;
  productionBatch?: ProductionBatchReference | null;
  warehousePickJobId: string;
  sourceProductionMaterialRequisitionItemId: string;
  inventoryReservationId?: string | null;
}

// ============================================================================
// 05: Stage 4 仓库发货（集结发料 vs 分区直发）
// ============================================================================

export interface WarehouseDispatch
  extends BaseEntity, HandoverDispatchFields, HandoverReceiptFields, HandoverLifecycleFields {
  warehouseDispatchNumber: string;
  dispatchMode: WarehouseDispatchMode;
  sendingStorageLocation: StorageLocationReference;
  dispatchingWarehouse?: WarehouseSpaceReference | null;
  receivingStorageLocation: StorageLocationReference;
}

export interface WarehouseDispatchItem extends BaseEntity, HandoverItemReceiptFields {
  lineNumber: number;
  lotNumber: string;
  qualityGrade: QualityGrade;
  quantity: number;
  returnableOverDispatchQuantity?: number | null;
  overDispatchNature?: OverDispatchNature | null;
  materialItem: MaterialItemReference;
  productionBatch?: ProductionBatchReference | null;
  sourceWarehouse?: WarehouseSpaceReference | null;
  warehouseDispatchId: string;
  sourceWarehousePickJobItemId: string;
  productionMaterialRequisitionItemId?: string | null;
}

// ============================================================================
// 06: Stage 5 厂内配送与显式交接
// ============================================================================

export interface InternalDelivery extends BaseEntity {
  internalDeliveryNumber: string;
  deliveryMode: InternalDeliveryMode;
  carrierName: string;
  carrierUsername?: string | null;
  vehicleNumber?: string | null;
  startedAt?: string | null;
  completedAt?: string | null;
  deliveryStatus: InternalDeliveryStatus;
  eventLogs?: ActivityEventLog[] | null;
}

export interface InternalDeliveryHandover extends BaseEntity {
  sequence: number;
  pickupSequence?: number | null;
  deliverySequence?: number | null;
  sendingStorageLocation: StorageLocationReference;
  sendingWarehouse?: WarehouseSpaceReference | null;
  receivingStorageLocation: StorageLocationReference;
  activityType: StockActivityType;
  activityNumber: string;
  packageCount: number;
  pickedUpAt?: string | null;
  pickedUpConfirmedBy?: string | null;
  handedOverAt?: string | null;
  handedOverConfirmedBy?: string | null;
  handedOverPackageCount?: number | null;
  handoverStatus: HandoverStatus;
  exceptionRemark?: string | null;
  internalDeliveryId: string;
  inboundDispatchId?: string | null;
  iqcDispatchId?: string | null;
  materialReturnId?: string | null;
  warehouseDispatchId?: string | null;
  shopFloorDispatchId?: string | null;
  warehousePickJobId?: string | null;
}

// ============================================================================
// 07: 全厂入厂、IQC、上架、退料与外发闭环活动
// ============================================================================

export interface ExternalDelivery
  extends BaseEntity, HandoverDispatchFields, HandoverReceiptFields, HandoverLifecycleFields {
  externalDeliveryNumber: string;
  senderReferenceNumber: string;
  senderDeliveryDate?: string | null;
  senderParty: Party;
  sendingStorageLocation?: StorageLocationReference | null;
  receivingStorageLocation: StorageLocationReference;
}

export interface ExternalDeliveryItem extends BaseEntity, HandoverItemReceiptFields {
  lineNumber: number;
  transferMaterialType: TransferMaterialType;
  transferNature: MaterialTransferNature;
  lotNumber?: string | null;
  quantity: number;
  unitOfMeasurement?: UnitOfMeasurement | null;
  wipProcessDescription?: string | null;
  isInspectionRequired: boolean;
  materialItem?: MaterialItemReference | null;
  productionBatch?: ProductionBatchReference | null;
  demandOrigin?: DemandOrigin | null;
  externalDeliveryId: string;
  boundRequisitionItemId?: string | null;
}

export interface InboundDispatch
  extends BaseEntity, HandoverDispatchFields, HandoverReceiptFields, HandoverLifecycleFields {
  inboundDispatchNumber: string;
  sendingStorageLocation: StorageLocationReference;
  receivingStorageLocation: StorageLocationReference;
}

export interface InboundDispatchItem extends BaseEntity, HandoverItemReceiptFields {
  lineNumber: number;
  lotNumber?: string | null;
  qualityGrade: QualityGrade;
  quantity: number;
  unitOfMeasurement?: UnitOfMeasurement | null;
  wipProcessDescription?: string | null;
  materialItem?: MaterialItemReference | null;
  productionBatch?: ProductionBatchReference | null;
  inboundDispatchId: string;
  sourceExternalDeliveryItemId: string;
}

export interface IqcInspection extends BaseEntity {
  inspectionNumber: string;
  inspectedAt: string;
  inspectedBy: string;
  samplingQuantity: number;
  defectiveSampleQuantity?: number | null;
  consumedSampleQuantity: number;
  inspectionResult: IqcInspectionResult;
  remark?: string | null;
  attachments?: Attachment[] | null;
  inboundDispatchItemId: string;
}

export interface IqcDispatch
  extends BaseEntity, HandoverDispatchFields, HandoverReceiptFields, HandoverLifecycleFields {
  iqcDispatchNumber: string;
  sendingStorageLocation: StorageLocationReference;
  receivingStorageLocation: StorageLocationReference;
}

export interface IqcDispatchItem extends BaseEntity, HandoverItemReceiptFields {
  lineNumber: number;
  lotNumber?: string | null;
  qualityGrade: QualityGrade;
  quantity: number;
  unitOfMeasurement?: UnitOfMeasurement | null;
  wipProcessDescription?: string | null;
  materialItem?: MaterialItemReference | null;
  productionBatch?: ProductionBatchReference | null;
  iqcDispatchId: string;
  sourceInboundDispatchItemId: string;
  iqcInspectionId?: string | null;
}

export interface MaterialTransfer
  extends BaseEntity, HandoverDispatchFields, HandoverReceiptFields, HandoverLifecycleFields {
  materialTransferNumber: string;
  storageLocation: StorageLocationReference;
}

export interface MaterialTransferItem extends BaseEntity, HandoverItemReceiptFields {
  lineNumber: number;
  lotNumber: string;
  qualityGrade: QualityGrade;
  quantity: number;
  materialItem: MaterialItemReference;
  sourceWarehouseSpace?: WarehouseSpaceReference | null;
  suggestedWarehouseSpace?: WarehouseSpaceReference | null;
  targetWarehouseSpace?: WarehouseSpaceReference | null;
  materialTransferId: string;
  sourceInboundDispatchItemId?: string | null;
  sourceIqcDispatchItemId?: string | null;
  sourceMaterialReturnItemId?: string | null;
  sourceMaterialTransferItemId?: string | null;
}

export interface MaterialReturn
  extends BaseEntity, HandoverDispatchFields, HandoverReceiptFields, HandoverLifecycleFields {
  materialReturnNumber: string;
  returnType: MaterialReturnType;
  sendingStorageLocation: StorageLocationReference;
  receivingStorageLocation: StorageLocationReference;
  sourceWarehouseDispatchId?: string | null;
}

export interface MaterialReturnItem extends BaseEntity, HandoverItemReceiptFields {
  lineNumber: number;
  transferMaterialType: TransferMaterialType;
  transferNature: MaterialTransferNature;
  lotNumber: string;
  qualityGrade: QualityGrade;
  quantity: number;
  materialItem: MaterialItemReference;
  demandOrigin?: DemandOrigin | null;
  materialReturnId: string;
  sourceWarehouseDispatchItemId?: string | null;
}

export interface ShopFloorDispatch
  extends BaseEntity, HandoverDispatchFields, HandoverReceiptFields, HandoverLifecycleFields {
  shopFloorDispatchNumber: string;
  outboundType?: ForwardingDeliveryType | null;
  sendingStorageLocation: StorageLocationReference;
  receivingStorageLocation: StorageLocationReference;
}

export interface ShopFloorDispatchItem extends BaseEntity, HandoverItemReceiptFields {
  lineNumber: number;
  transferMaterialType: TransferMaterialType;
  transferNature: MaterialTransferNature;
  lotNumber?: string | null;
  qualityGrade: QualityGrade;
  quantity: number;
  unitOfMeasurement?: UnitOfMeasurement | null;
  wipProcessDescription?: string | null;
  materialItem?: MaterialItemReference | null;
  productionBatch?: ProductionBatchReference | null;
  shopFloorDispatchId: string;
}

export interface OutboundDelivery
  extends BaseEntity, HandoverDispatchFields, HandoverReceiptFields, HandoverLifecycleFields {
  outboundDeliveryNumber: string;
  outboundType?: ForwardingDeliveryType | null;
  deliveryMeans?: DeliveryMeans | null;
  carrierName?: string | null;
  vehicleNumber?: string | null;
  carrierParty?: Party | null;
  sendingStorageLocation: StorageLocationReference;
  receivingStorageLocation: StorageLocationReference;
  receiverParty: Party;
}

export interface OutboundDeliveryItem extends BaseEntity, HandoverItemReceiptFields {
  lineNumber: number;
  lotNumber?: string | null;
  qualityGrade: QualityGrade;
  quantity: number;
  unitOfMeasurement?: UnitOfMeasurement | null;
  wipProcessDescription?: string | null;
  materialItem?: MaterialItemReference | null;
  productionBatch?: ProductionBatchReference | null;
  outboundDeliveryId: string;
  sourceShopFloorDispatchItemId?: string | null;
  sourceWarehouseDispatchItemId?: string | null;
  sourceInboundDispatchItemId?: string | null;
  sourceIqcDispatchItemId?: string | null;
}

export interface MaterialTransferJournal extends BaseEntity {
  transactionDate: string;
  transferNature: MaterialTransferNature;
  direction: FlowDirection;
  transferMaterialType: TransferMaterialType;
  lotNumber: string;
  qualityGrade: QualityGrade;
  quantity: number;
  unitOfMeasurement: UnitOfMeasurement;
  postingPeriod: string;
  postedAt?: string | null;
  postedBy?: string | null;
  demandOriginNumber?: string | null;
  sourceActivityType: StockActivityType;
  sourceActivityNumber: string;
  isArchived: boolean;
  materialItemId?: string | null;
  subjectLocationId: string;
  subjectWarehouseSpaceId?: string | null;
  relatedLocationId: string;
  sourceExternalDeliveryItemId?: string | null;
  sourceInboundDispatchItemId?: string | null;
  sourceIqcInspectionId?: string | null;
  sourceIqcDispatchItemId?: string | null;
  sourceMaterialTransferItemId?: string | null;
  sourceMaterialReturnItemId?: string | null;
  sourceWarehousePickJobItemId?: string | null;
  sourceWarehouseDispatchItemId?: string | null;
  sourceShopFloorDispatchItemId?: string | null;
  sourceOutboundDeliveryItemId?: string | null;
  sourceInventoryAdjustmentId?: string | null;
}

// ============================================================================
// 原型全量内存态数据集聚合结构
// ============================================================================

export interface MantisMockDataset {
  // 00 主数据与库位
  productCategories: ProductCategory[];
  models: Model[];
  modelColors: ModelColor[];
  modelSizes: ModelSize[];
  modelSkus: ModelSku[];
  materialCategories: MaterialCategory[];
  materialItems: MaterialItem[];
  storageLocations: StorageLocation[];
  warehouseSpaces: WarehouseSpace[];
  materialItemWarehouseSpaceAssignments: MaterialItemWarehouseSpaceAssignment[];
  // 01 Reference 台账
  billsOfMaterials: BillOfMaterial[];
  billOfMaterialItems: BillOfMaterialItem[];
  routingOperations: RoutingOperation[];
  productionBatches: ProductionBatch[];
  productionBatchSkuItems: ProductionBatchSkuItem[];
  productionBatchSchedules: ProductionBatchSchedule[];
  wipInventories: WipInventory[];
  wipInventoryComponents: WipInventoryComponent[];
  customMadeFormulations: CustomMadeFormulation[];
  customMadeFormulationItems: CustomMadeFormulationItem[];
  inventoryLedgerBalances: InventoryLedgerBalance[];
  // 01b 销售订单与销售批次
  salesOrders: SalesOrder[];
  salesLots: SalesLot[];
  salesLotSkuItems: SalesLotSkuItem[];
  salesLotAccessoryItems: SalesLotAccessoryItem[];
  // 02 Stage 1
  materialRequirements: MaterialRequirement[];
  materialRequirementItems: MaterialRequirementItem[];
  // 03 Stage 2
  productionMaterialRequisitions: ProductionMaterialRequisition[];
  productionMaterialRequisitionItems: ProductionMaterialRequisitionItem[];
  inventoryReservations: InventoryReservation[];
  // 04 Stage 3
  warehousePickJobs: WarehousePickJob[];
  warehousePickJobItems: WarehousePickJobItem[];
  // 05 Stage 4
  warehouseDispatches: WarehouseDispatch[];
  warehouseDispatchItems: WarehouseDispatchItem[];
  // 06 Stage 5
  internalDeliveries: InternalDelivery[];
  internalDeliveryHandovers: InternalDeliveryHandover[];
  // 07 全厂闭环
  externalDeliveries: ExternalDelivery[];
  externalDeliveryItems: ExternalDeliveryItem[];
  inboundDispatches: InboundDispatch[];
  inboundDispatchItems: InboundDispatchItem[];
  iqcInspections: IqcInspection[];
  iqcDispatches: IqcDispatch[];
  iqcDispatchItems: IqcDispatchItem[];
  materialTransfers: MaterialTransfer[];
  materialTransferItems: MaterialTransferItem[];
  materialReturns: MaterialReturn[];
  materialReturnItems: MaterialReturnItem[];
  shopFloorDispatches: ShopFloorDispatch[];
  shopFloorDispatchItems: ShopFloorDispatchItem[];
  outboundDeliveries: OutboundDelivery[];
  outboundDeliveryItems: OutboundDeliveryItem[];
  materialTransferJournals: MaterialTransferJournal[];
}
