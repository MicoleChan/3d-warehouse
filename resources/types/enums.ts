import { defineMeta } from './meta';

// ============================================================================
// 通用与目录枚举（Common, ProductCatalog, StockCatalog）
// ============================================================================

export type Currency =
  | 'CNY'
  | 'HKD'
  | 'USD'
  | 'EUR'
  | 'JPY'
  | 'CAD'
  | 'CHF'
  | 'GBP'
  | 'AUD'
  | 'MOP'
  | 'THB';

export type Factory = 'GB' | 'GW' | 'GM';

export type UnitOfMeasurement = 'PC' | 'PR' | 'SET' | 'KG' | 'G' | 'MM' | 'CM' | 'M';

export type DeliveryMeans =
  | 'BY_AIR'
  | 'BY_COURIER'
  | 'BY_LORRY'
  | 'BY_SEA'
  | 'BY_SHIP'
  | 'BY_TRUCK'
  | 'SELF_PICKUP'
  | 'COMPANY_VEHICLE';

export type PricingMethod = 'DDP' | 'FOB' | 'CIF' | 'EXW' | 'CPT' | 'FCA' | 'DDU';

export type SettlementMode = 'TELEGRAPHIC_TRANSFER' | 'REMITTANCE' | 'MAIL_TRANSFER' | 'CASH';

export type AssemblyType =
  | 'RIGHT_TEMPLE'
  | 'LEFT_TEMPLE'
  | 'FRONT_RIM'
  | 'TEMPLE'
  | 'LENS'
  | 'FRAME';

export type ComponentApplication =
  | 'TL'
  | 'NP'
  | 'EP'
  | 'NB'
  | 'SC'
  | 'LG'
  | 'NL'
  | 'LENS'
  | 'OTHERS';

export type SalesOrderStatus = 'DRAFT' | 'CONFIRMED' | 'IN_PRODUCTION' | 'COMPLETED' | 'CANCELLED';

export type SalesLotStatus = 'DRAFT' | 'OPENED' | 'IN_PRODUCTION' | 'CLOSED' | 'CANCELLED';

export type SalesAccessoryDemandType = 'ASSEMBLY' | 'SPARE_PART';

export type ProductWorkflowStatus = 'RD_PENDING' | 'PD_PENDING' | 'SA_PENDING' | 'ANNOUNCED';
export type ApplicationType = 'SUNGLASS' | 'OPTICAL' | 'READING' | 'PROTECTIVE';
export type FrontStructure = 'FULL_RIM' | 'SEMI_RIMLESS' | 'RIMLESS';
export type FrontCurvature = 'BASE_6' | 'BASE_8D' | 'MASK_BASE_6';
export type ProductStructuralSection = 'WHOLE' | 'FRONT' | 'PIVOT' | 'TEMPLE' | 'LENS';
export type ColorFamily =
  | 'BLACK'
  | 'TORTOISE'
  | 'CRYSTAL'
  | 'GOLD'
  | 'SILVER'
  | 'GUNMETAL'
  | 'BROWN'
  | 'BLUE'
  | 'GREEN'
  | 'RED_PINK'
  | 'MULTICOLOR';

export type MaterialClass = 'RAW_MATERIAL' | 'ACCESSORY' | 'CONSUMABLE' | 'PACKAGING' | 'TOOL';
export type AccessoryType = 'CUSTOM_MADE_ITEM' | 'PURCHASED_ACCESSORY' | 'PURCHASED_KIT';
export type QuantityFormat = 'INTEGER' | 'ONE_DECIMAL' | 'TWO_DECIMALS' | 'THREE_DECIMALS';
export type InspectionPolicy = 'REQUIRED' | 'EXEMPT';
export type PairOrientation = 'LEFT_RIGHT' | 'TOP_BOTTOM';

// ============================================================================
// MRP 领域枚举（ontology/mantis/mrp.tsp）
// ============================================================================

export type ShopFloorProcessType =
  | 'CUTTING'
  | 'CNC_MILLING'
  | 'SOLDERING'
  | 'POLISHING'
  | 'TUMBLING'
  | 'PLATING'
  | 'COLORING'
  | 'ASSEMBLY'
  | 'PACKAGING';

export type MaterialRequirementStatus =
  | 'DRAFT'
  | 'CONFIRMED'
  | 'REQUISITIONING'
  | 'COMPLETED'
  | 'CANCELLED';

export type MaterialDemandMode = 'GROUND_UP' | 'WIP_RESUMING' | 'EXTRA_ASSEMBLY';

export type ScrapCalculationMode = 'UNIVERSAL' | 'BY_MODE';

export type RequisitionSupplySource = 'WAREHOUSE_STOCK' | 'NEW_PURCHASE' | 'WIP_STOCK';

// ============================================================================
// 仓储领域枚举（ontology/mantis/warehouse.tsp）
// ============================================================================

export type StorageLocationType = 'INTERNAL' | 'EXTERNAL' | 'VIRTUAL';

export type StorageLocationSubType =
  | 'WAREHOUSE'
  | 'SHOP_FLOOR'
  | 'FACTORY_GATEHOUSE'
  | 'IQC_ROOM'
  | 'VENDOR'
  | 'SUBCONTRACTOR'
  | 'OUTSOURCING_CONTRACTOR'
  | 'GROUP_COMPANY'
  | 'OTHER_PARTICIPANT'
  | 'WRITE_OFF'
  | 'PHYSICAL_COUNT_DISCREPANCY'
  | 'PRODUCTION_BATCH'
  | 'PRODUCT'
  | 'RETURN';

export type WarehouseSpaceType = 'WAREHOUSE' | 'ZONE' | 'AISLE' | 'RACK' | 'SHELF_LEVEL';

export type MaterialReturnType = 'OVER_DISPATCH_RETURN' | 'WORKSHOP_RETURN';

export type OverDispatchNature =
  | 'WORKSHOP_OVERSIZED_CUTTING'
  | 'DEFECT_REPLACEMENT_PREP'
  | 'OTHERS';

export type PickJobStatus = 'DRAFT' | 'ASSIGNED' | 'PICKING' | 'COMPLETED' | 'CANCELLED';

export type PickItemStatus =
  | 'PLANNED'
  | 'PICKED'
  | 'DISPATCH_RECEIVED'
  | 'DISPATCH_VERIFIED'
  | 'DISPATCHED'
  | 'CANCELLED';

export type WarehouseDispatchMode = 'INTEGRATED' | 'ZONE_DIRECT';

export type ReservationStatus = 'RESERVED' | 'PARTIALLY_FULFILLED' | 'FULFILLED' | 'RELEASED';

// ============================================================================
// 物流领域枚举（ontology/mantis/logistics.tsp）
// ============================================================================

export type StockActivityType =
  | 'EXTERNAL_DELIVERY'
  | 'INBOUND_DISPATCH'
  | 'IQC_INSPECTION'
  | 'IQC_DISPATCH'
  | 'MATERIAL_TRANSFER'
  | 'MATERIAL_RETURN'
  | 'PRODUCTION_MATERIAL_REQUISITION'
  | 'WAREHOUSE_PICK_JOB'
  | 'WAREHOUSE_DISPATCH'
  | 'SHOP_FLOOR_DISPATCH'
  | 'OUTBOUND_DELIVERY'
  | 'INTERNAL_DELIVERY'
  | 'INVENTORY_ADJUSTMENT';

export type RequisitionStatus =
  | 'DRAFT'
  | 'SUBMITTED'
  | 'ACCEPTED'
  | 'IN_PREPARATION'
  | 'COMPLETED'
  | 'CLOSED'
  | 'CANCELLED';

export type HandoverActivityStatus =
  | 'DRAFT'
  | 'PREPARING'
  | 'DISPATCHED'
  | 'IN_TRANSIT'
  | 'RECEIVED'
  | 'VERIFIED'
  | 'CANCELLED';

export type ActivityOperation =
  | 'CREATE'
  | 'PREPARE'
  | 'SUBMIT'
  | 'ACCEPT'
  | 'DISPATCH'
  | 'PICK_UP'
  | 'HAND_OVER'
  | 'RECEIVE'
  | 'VERIFY'
  | 'RESOLVE_DISCREPANCY'
  | 'CLOSE_REMAINING'
  | 'COMPLETE'
  | 'CANCEL';

export type HandoverMode = 'FACE_TO_FACE' | 'INTERNAL_DELIVERY' | 'EXTERNAL_CARRIER';

export type InternalDeliveryMode =
  | 'POINT_TO_POINT'
  | 'SINGLE_PICKUP_MULTI_DELIVERY'
  | 'MULTI_PICKUP_UNIFIED_DELIVERY';

export type InternalDeliveryStatus = 'PLANNED' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED';

export type HandoverStatus = 'PENDING_PICKUP' | 'PICKED_UP' | 'HANDED_OVER' | 'EXCEPTION';

export type DiscrepancyResolution =
  | 'ACCEPT_AS_VERIFIED'
  | 'REPLENISH_BY_SENDER'
  | 'RETURN_TO_SENDER'
  | 'WRITE_OFF';

export type Priority = 'NORMAL' | 'URGENT';

export type ForwardingDeliveryType =
  | 'PURCHASE_REPLACEMENT_ISSUE'
  | 'PURCHASE_RETURN_ISSUE'
  | 'LOAN_ISSUE'
  | 'RETURN_BORROWED_MATERIAL'
  | 'INTER_COMPANY_TRANSFER_OUT'
  | 'SUBCONTRACT_ISSUE'
  | 'OUTSOURCING_ISSUE'
  | 'MATERIAL_SALE'
  | 'MARKETING_COST'
  | 'INTER_COMPANY_PRODUCTION';

export type DemandOriginType =
  | 'PRODUCTION_ORDER'
  | 'PRODUCTION_BATCH'
  | 'PURCHASE_ORDER'
  | 'SUBCONTRACT_ORDER'
  | 'SAMPLE_REQUEST'
  | 'RD_REQUEST'
  | 'TOOLING_REQUEST'
  | 'DEPARTMENT_REQUEST'
  | 'FORWARDING_REQUEST'
  | 'OTHERS';

export type IqcInspectionResult = 'ACCEPTED' | 'CONDITIONALLY_ACCEPTED' | 'REJECTED';

export type TransferMaterialType =
  | 'RAW_MATERIAL'
  | 'PURCHASED_COMPONENT'
  | 'SELF_MANUFACTURED_COMPONENT'
  | 'IN_HOUSE_TRANSFER_COMPONENT'
  | 'WORK_IN_PROGRESS'
  | 'SUB_ASSEMBLY'
  | 'ASSEMBLY'
  | 'PRODUCT';

export type MaterialTransferNature =
  | 'PURCHASE_RECEIPT'
  | 'PURCHASE_REPLACEMENT_RECEIPT'
  | 'SUBCONTRACT_RECEIPT'
  | 'OUTSOURCING_RECEIPT'
  | 'BORROW_RECEIPT'
  | 'INTER_COMPANY_TRANSFER_IN'
  | 'PRODUCTION_ISSUE'
  | 'STORAGE_ISSUE'
  | 'WORKSHOP_MATERIAL_ALLOCATION'
  | 'WORKSHOP_SURPLUS_RETURN'
  | 'PURCHASE_REPLACEMENT_ISSUE'
  | 'SUBCONTRACT_ISSUE'
  | 'OUTSOURCING_ISSUE'
  | 'LOAN_ISSUE'
  | 'INTER_COMPANY_TRANSFER_OUT'
  | 'DAMAGED'
  | 'LOST'
  | 'RECYCLING'
  | 'STOCK_TAKE_ADJUSTMENT'
  | 'WRITTEN_OFF'
  | 'PRODUCTION_PROCESS'
  | 'PRODUCT_COST'
  | 'DELIVERY_LOGISTICS'
  | 'WAREHOUSE_REINSPECTION'
  | 'REINSPECTED_STORAGE'
  | 'INTER_WAREHOUSE_TRANSFER_OUT'
  | 'INTER_WAREHOUSE_TRANSFER_IN'
  | 'PURCHASE_RETURN_ISSUE'
  | 'RECOVER_LOANED_MATERIAL'
  | 'RETURN_BORROWED_MATERIAL'
  | 'WORKSHOP_RETURN'
  | 'WRONG_MATERIAL_EXCHANGE'
  | 'TOOLING_MATERIAL_USAGE'
  | 'TOOLING_SURPLUS_RETURN'
  | 'RD_MATERIAL_USAGE'
  | 'RD_SURPLUS_RETURN'
  | 'TESTING_MATERIAL_USAGE'
  | 'TESTING_SURPLUS_RETURN'
  | 'DEPARTMENT_INTERNAL_USE'
  | 'TRANSPORT_PACKAGING_USAGE'
  | 'MATERIAL_SALE'
  | 'MARKETING_COST'
  | 'INTERNAL_MATERIAL_TRANSFER'
  | 'WORKSHOP_RETURN_RECEIPT'
  | 'SAMPLE_MATERIAL_USAGE'
  | 'SAMPLE_SURPLUS_RETURN'
  | 'RELOCATION_TRANSFER_IN'
  | 'RELOCATION_TRANSFER_OUT'
  | 'SELF_MANUFACTURED_COMPONENT_ISSUE'
  | 'SELF_MANUFACTURED_COMPONENT_STORAGE'
  | 'SUBCONTRACT_SURPLUS_RETURN'
  | 'CUSTOMER_SUPPLIED_MATERIAL'
  | 'PRODUCTION_COMPLETION'
  | 'INTER_COMPANY_PRODUCTION';

export type QualityGrade =
  | 'GOOD'
  | 'DEFECTIVE'
  | 'UNCLASSIFIED'
  | 'REWORKED'
  | 'PENDING_REWORK'
  | 'RUINED'
  | 'BRAND_NEW'
  | 'REGROUND'
  | 'PENDING_REGROUND'
  | 'VOIDED';

export type FlowDirection = 'INWARD' | 'OUTWARD';

// ============================================================================
// 核心枚举 UI 元数据定义（基于 defineMeta）
// ============================================================================

export const MATERIAL_REQUIREMENT_STATUS_META = defineMeta<MaterialRequirementStatus>({
  DRAFT: { label: '草拟', variant: 'neutral' },
  CONFIRMED: { label: '已确认', variant: 'info' },
  REQUISITIONING: { label: '请领中', variant: 'warning' },
  COMPLETED: { label: '已完成', variant: 'success' },
  CANCELLED: { label: '已取消', variant: 'secondary' }
});

export const REQUISITION_STATUS_META = defineMeta<RequisitionStatus>({
  DRAFT: { label: '草拟', variant: 'neutral' },
  SUBMITTED: { label: '已提交', variant: 'info' },
  ACCEPTED: { label: '已接收', variant: 'cyan' },
  IN_PREPARATION: { label: '备料中', variant: 'warning' },
  COMPLETED: { label: '已完成', variant: 'success' },
  CLOSED: { label: '已关闭', variant: 'secondary' },
  CANCELLED: { label: '已取消', variant: 'destructive' }
});

export const REQUISITION_SUPPLY_SOURCE_META = defineMeta<RequisitionSupplySource>({
  WAREHOUSE_STOCK: { label: '仓库现货', variant: 'info' },
  NEW_PURCHASE: { label: '新购来料', variant: 'purple' },
  WIP_STOCK: { label: '在制品库', variant: 'orange' }
});

export const PICK_JOB_STATUS_META = defineMeta<PickJobStatus>({
  DRAFT: { label: '草拟', variant: 'neutral' },
  ASSIGNED: { label: '已分派', variant: 'info' },
  PICKING: { label: '拣货中', variant: 'warning' },
  COMPLETED: { label: '已完成', variant: 'success' },
  CANCELLED: { label: '已作废', variant: 'secondary' }
});

export const PICK_ITEM_STATUS_META = defineMeta<PickItemStatus>({
  PLANNED: { label: '待拣货', variant: 'neutral' },
  PICKED: { label: '已拣货', variant: 'info' },
  DISPATCH_RECEIVED: { label: '待发初收', variant: 'cyan' },
  DISPATCH_VERIFIED: { label: '待发核实', variant: 'purple' },
  DISPATCHED: { label: '已出库', variant: 'success' },
  CANCELLED: { label: '已作废', variant: 'secondary' }
});

export const WAREHOUSE_DISPATCH_MODE_META = defineMeta<WarehouseDispatchMode>({
  INTEGRATED: { label: '集结发料', variant: 'info' },
  ZONE_DIRECT: { label: '分区直发', variant: 'cyan' }
});

export const HANDOVER_ACTIVITY_STATUS_META = defineMeta<HandoverActivityStatus>({
  DRAFT: { label: '草拟', variant: 'neutral' },
  PREPARING: { label: '备货中', variant: 'secondary' },
  DISPATCHED: { label: '已发出', variant: 'info' },
  IN_TRANSIT: { label: '配送中', variant: 'warning' },
  RECEIVED: { label: '已初收', variant: 'cyan' },
  VERIFIED: { label: '已核实', variant: 'success' },
  CANCELLED: { label: '已作废', variant: 'destructive' }
});

export const INTERNAL_DELIVERY_MODE_META = defineMeta<InternalDeliveryMode>({
  POINT_TO_POINT: { label: '点对点', variant: 'neutral' },
  SINGLE_PICKUP_MULTI_DELIVERY: { label: '单点多配', variant: 'info' },
  MULTI_PICKUP_UNIFIED_DELIVERY: { label: '多点统配', variant: 'purple' }
});

export const INTERNAL_DELIVERY_STATUS_META = defineMeta<InternalDeliveryStatus>({
  PLANNED: { label: '已计划', variant: 'neutral' },
  IN_PROGRESS: { label: '配送中', variant: 'warning' },
  COMPLETED: { label: '已完成', variant: 'success' },
  CANCELLED: { label: '已取消', variant: 'secondary' }
});

export const HANDOVER_STATUS_META = defineMeta<HandoverStatus>({
  PENDING_PICKUP: { label: '待取件', variant: 'neutral' },
  PICKED_UP: { label: '已取件', variant: 'info' },
  HANDED_OVER: { label: '已交付', variant: 'success' },
  EXCEPTION: { label: '交接异常', variant: 'destructive' }
});

export const RESERVATION_STATUS_META = defineMeta<ReservationStatus>({
  RESERVED: { label: '已预留', variant: 'info' },
  PARTIALLY_FULFILLED: { label: '部分履行', variant: 'warning' },
  FULFILLED: { label: '已履行', variant: 'success' },
  RELEASED: { label: '已释放', variant: 'secondary' }
});

export const QUALITY_GRADE_META = defineMeta<QualityGrade>({
  GOOD: { label: '正品', variant: 'success' },
  DEFECTIVE: { label: '次品', variant: 'warning' },
  UNCLASSIFIED: { label: '未分级', variant: 'neutral' },
  REWORKED: { label: '已翻工', variant: 'info' },
  PENDING_REWORK: { label: '待翻工', variant: 'warning' },
  RUINED: { label: '废品', variant: 'destructive' },
  BRAND_NEW: { label: '全新', variant: 'success' },
  REGROUND: { label: '已翻磨', variant: 'info' },
  PENDING_REGROUND: { label: '待翻磨', variant: 'warning' },
  VOIDED: { label: '作废', variant: 'secondary' }
});

export const STOCK_ACTIVITY_TYPE_META = defineMeta<StockActivityType>({
  EXTERNAL_DELIVERY: { label: '送货进厂', variant: 'info' },
  INBOUND_DISPATCH: { label: '入厂派送', variant: 'cyan' },
  IQC_INSPECTION: { label: '来料品检', variant: 'purple' },
  IQC_DISPATCH: { label: '品检派送', variant: 'purple' },
  MATERIAL_TRANSFER: { label: '库内移库', variant: 'neutral' },
  MATERIAL_RETURN: { label: '物料退料', variant: 'orange' },
  PRODUCTION_MATERIAL_REQUISITION: { label: '生产请领', variant: 'info' },
  WAREHOUSE_PICK_JOB: { label: '仓库拣货', variant: 'cyan' },
  WAREHOUSE_DISPATCH: { label: '仓库发货', variant: 'success' },
  SHOP_FLOOR_DISPATCH: { label: '工场派送', variant: 'warning' },
  OUTBOUND_DELIVERY: { label: '对外出厂', variant: 'secondary' },
  INTERNAL_DELIVERY: { label: '厂内配送', variant: 'info' },
  INVENTORY_ADJUSTMENT: { label: '库存调整', variant: 'destructive' }
});

export const HANDLING_PRIORITY_META = defineMeta<Priority>({
  NORMAL: { label: '正常', variant: 'neutral' },
  URGENT: { label: '紧急', variant: 'destructive' }
});

export const DISCREPANCY_RESOLUTION_META = defineMeta<DiscrepancyResolution>({
  ACCEPT_AS_VERIFIED: { label: '按实接收', variant: 'info' },
  REPLENISH_BY_SENDER: { label: '差额补发', variant: 'warning' },
  RETURN_TO_SENDER: { label: '退回发出', variant: 'orange' },
  WRITE_OFF: { label: '报损核销', variant: 'destructive' }
});

export const MATERIAL_RETURN_TYPE_META = defineMeta<MaterialReturnType>({
  OVER_DISPATCH_RETURN: { label: '超发退料', variant: 'cyan' },
  WORKSHOP_RETURN: { label: '工场退料', variant: 'orange' }
});

export const OVER_DISPATCH_NATURE_META = defineMeta<OverDispatchNature>({
  WORKSHOP_OVERSIZED_CUTTING: { label: '工场开料', variant: 'cyan' },
  DEFECT_REPLACEMENT_PREP: { label: '替补备料', variant: 'warning' },
  OTHERS: { label: '其他', variant: 'neutral' }
});

export const DELIVERY_MEANS_META = defineMeta<DeliveryMeans>({
  BY_AIR: { label: '空运', variant: 'info' },
  BY_COURIER: { label: '快递', variant: 'cyan' },
  BY_LORRY: { label: '货柜拖车', variant: 'neutral' },
  BY_SEA: { label: '海运', variant: 'info' },
  BY_SHIP: { label: '船运', variant: 'info' },
  BY_TRUCK: { label: '货车运输', variant: 'secondary' },
  SELF_PICKUP: { label: '自己提货', variant: 'neutral' },
  COMPANY_VEHICLE: { label: '本厂车辆', variant: 'success' }
});

// ============================================================================
// 00 & 01 主数据枚举元数据（严格对齐 ontology/mantis/*.tsp 定义）
// ============================================================================

export const FACTORY_META = defineMeta<Factory>({
  GB: { label: '朗轩', variant: 'neutral' },
  GW: { label: '颖宝', variant: 'neutral' },
  GM: { label: '怡亿', variant: 'neutral' }
});

export const UNIT_OF_MEASUREMENT_META = defineMeta<UnitOfMeasurement>({
  PC: { label: '件', variant: 'neutral' },
  PR: { label: '对', variant: 'neutral' },
  SET: { label: '套', variant: 'neutral' },
  KG: { label: '公斤', variant: 'neutral' },
  G: { label: '克', variant: 'neutral' },
  MM: { label: '毫米', variant: 'neutral' },
  CM: { label: '厘米', variant: 'neutral' },
  M: { label: '米', variant: 'neutral' }
});

export const MATERIAL_CLASS_META = defineMeta<MaterialClass>({
  RAW_MATERIAL: { label: '原料', variant: 'info' },
  ACCESSORY: { label: '配件', variant: 'purple' },
  CONSUMABLE: { label: '消耗品', variant: 'orange' },
  PACKAGING: { label: '包装材料', variant: 'cyan' },
  TOOL: { label: '刀具', variant: 'neutral' }
});

export const ACCESSORY_TYPE_META = defineMeta<AccessoryType>({
  CUSTOM_MADE_ITEM: { label: '自造配件', variant: 'purple' },
  PURCHASED_ACCESSORY: { label: '外购配件', variant: 'neutral' },
  PURCHASED_KIT: { label: '外购套件', variant: 'cyan' }
});

export const INSPECTION_POLICY_META = defineMeta<InspectionPolicy>({
  REQUIRED: { label: '要检', variant: 'warning' },
  EXEMPT: { label: '免检', variant: 'success' }
});

export const PAIR_ORIENTATION_META = defineMeta<PairOrientation>({
  LEFT_RIGHT: { label: '左右', variant: 'cyan' },
  TOP_BOTTOM: { label: '上下', variant: 'cyan' }
});

export const PRODUCT_WORKFLOW_STATUS_META = defineMeta<ProductWorkflowStatus>({
  RD_PENDING: { label: '研发待确认', variant: 'neutral' },
  PD_PENDING: { label: '开发待确认', variant: 'warning' },
  SA_PENDING: { label: '业务待确认', variant: 'info' },
  ANNOUNCED: { label: '已公告', variant: 'success' }
});

export const APPLICATION_TYPE_META = defineMeta<ApplicationType>({
  SUNGLASS: { label: '太阳镜', variant: 'orange' },
  OPTICAL: { label: '配光镜', variant: 'info' },
  READING: { label: '老花镜', variant: 'cyan' },
  PROTECTIVE: { label: '护目镜', variant: 'neutral' }
});

export const FRONT_STRUCTURE_META = defineMeta<FrontStructure>({
  FULL_RIM: { label: '全圈', variant: 'neutral' },
  SEMI_RIMLESS: { label: '鱼丝前圈', variant: 'info' },
  RIMLESS: { label: '无边前圈', variant: 'cyan' }
});

export const FRONT_CURVATURE_META = defineMeta<FrontCurvature>({
  BASE_6: { label: 'Base6', variant: 'neutral' },
  BASE_8D: { label: 'Base8D', variant: 'neutral' },
  MASK_BASE_6: { label: 'MaskBase6', variant: 'neutral' }
});

export const PRODUCT_STRUCTURAL_SECTION_META = defineMeta<ProductStructuralSection>({
  WHOLE: { label: '全架', variant: 'neutral' },
  FRONT: { label: '前圈区', variant: 'info' },
  PIVOT: { label: '转接区', variant: 'cyan' },
  TEMPLE: { label: '镜腿区', variant: 'purple' },
  LENS: { label: '镜片', variant: 'orange' }
});

export const COLOR_FAMILY_META = defineMeta<ColorFamily>({
  BLACK: { label: '黑', variant: 'neutral' },
  TORTOISE: { label: '玳瑁', variant: 'orange' },
  CRYSTAL: { label: '透明', variant: 'neutral' },
  GOLD: { label: '金', variant: 'warning' },
  SILVER: { label: '银', variant: 'neutral' },
  GUNMETAL: { label: '枪色', variant: 'secondary' },
  BROWN: { label: '棕', variant: 'orange' },
  BLUE: { label: '蓝', variant: 'info' },
  GREEN: { label: '绿', variant: 'success' },
  RED_PINK: { label: '红粉', variant: 'pink' },
  MULTICOLOR: { label: '多色拼接', variant: 'purple' }
});

export const SHOP_FLOOR_PROCESS_TYPE_META = defineMeta<ShopFloorProcessType>({
  CUTTING: { label: '开料', variant: 'neutral' },
  CNC_MILLING: { label: '锣圈', variant: 'info' },
  SOLDERING: { label: '烧焊', variant: 'orange' },
  POLISHING: { label: '打磨', variant: 'cyan' },
  TUMBLING: { label: '滚筒', variant: 'neutral' },
  PLATING: { label: '电镀', variant: 'purple' },
  COLORING: { label: '加色', variant: 'pink' },
  ASSEMBLY: { label: '装配', variant: 'success' },
  PACKAGING: { label: '包装', variant: 'secondary' }
});

export const STORAGE_LOCATION_TYPE_META = defineMeta<StorageLocationType>({
  INTERNAL: { label: '内部', variant: 'info' },
  EXTERNAL: { label: '外部', variant: 'purple' },
  VIRTUAL: { label: '虚拟', variant: 'neutral' }
});

export const STORAGE_LOCATION_SUB_TYPE_META = defineMeta<StorageLocationSubType>({
  WAREHOUSE: { label: '仓库', variant: 'info' },
  SHOP_FLOOR: { label: '工场', variant: 'cyan' },
  FACTORY_GATEHOUSE: { label: '工厂大门', variant: 'orange' },
  IQC_ROOM: { label: 'IQC品检室', variant: 'purple' },
  VENDOR: { label: '供应商', variant: 'neutral' },
  SUBCONTRACTOR: { label: '外发加工厂', variant: 'neutral' },
  OUTSOURCING_CONTRACTOR: { label: '外判加工厂', variant: 'neutral' },
  GROUP_COMPANY: { label: '集团兄弟公司', variant: 'neutral' },
  OTHER_PARTICIPANT: { label: '其他合作方', variant: 'neutral' },
  WRITE_OFF: { label: '报废注销', variant: 'secondary' },
  PHYSICAL_COUNT_DISCREPANCY: { label: '盘点差异', variant: 'warning' },
  PRODUCTION_BATCH: { label: '生产批次', variant: 'neutral' },
  PRODUCT: { label: '产品产出', variant: 'success' },
  RETURN: { label: '退回', variant: 'orange' }
});

export const WAREHOUSE_SPACE_TYPE_META = defineMeta<WarehouseSpaceType>({
  WAREHOUSE: { label: '仓库', variant: 'info' },
  ZONE: { label: '分区', variant: 'cyan' },
  AISLE: { label: '巷', variant: 'purple' },
  RACK: { label: '架', variant: 'orange' },
  SHELF_LEVEL: { label: '层', variant: 'neutral' }
});

export const SALES_ORDER_STATUS_META = defineMeta<SalesOrderStatus>({
  DRAFT: { label: '草拟', variant: 'neutral' },
  CONFIRMED: { label: '已确认', variant: 'info' },
  IN_PRODUCTION: { label: '生产中', variant: 'warning' },
  COMPLETED: { label: '已完成', variant: 'success' },
  CANCELLED: { label: '已取消', variant: 'secondary' }
});

export const SALES_LOT_STATUS_META = defineMeta<SalesLotStatus>({
  DRAFT: { label: '草拟', variant: 'neutral' },
  OPENED: { label: '已打开', variant: 'info' },
  IN_PRODUCTION: { label: '排产中', variant: 'warning' },
  CLOSED: { label: '已关闭', variant: 'success' },
  CANCELLED: { label: '已取消', variant: 'secondary' }
});

export const SALES_ACCESSORY_DEMAND_TYPE_META = defineMeta<SalesAccessoryDemandType>({
  ASSEMBLY: { label: '组合件', variant: 'cyan' },
  SPARE_PART: { label: '备件', variant: 'purple' }
});
