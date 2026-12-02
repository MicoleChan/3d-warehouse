# 物流、仓储与 MRP 扩展领域设计规范（Logistics, Warehouse & MRP Activity Specification）

> **流程依据**：`01-factory-layout-and-document-flow.drawio` · `MRP extenion v1.4.xlsx` · [`mrp-extension-v1.4-design.md`](mrp-extension-v1.4-design.md)
>
> **前置算法依据**：[`mrp-algorithm-v1.2-with-leftover.md`](../mrp/mrp-algorithm-v1.2-with-leftover.md)
>
> **关联本体文件**：
>
> - 物料需求计划领域：[`ontology/mantis/mrp.tsp`](../../../ontology/mantis/mrp.tsp)（`namespace Mantis.Mrp`）— BoM 与投用工场、工艺路线、生产批次排期（$\text{PB}_u$/$\text{SD}_{u\text{-}p}$）、在库 WIP 构件、自制开料方案、生产物料需求（`MaterialRequirement`）、生产物料请领（`ProductionMaterialRequisition`）
> - 物流领域：[`ontology/mantis/logistics.tsp`](../../../ontology/mantis/logistics.tsp)（`namespace Mantis.Logistics`）— 活动通用枚举与三段式字段组、大门收发、IQC 抽检与分级派送、工场直交派送（`ShopFloorDispatch`）、对外出厂（`OutboundDelivery`）、厂内配送（`InternalDelivery`）
> - 仓储领域：[`ontology/mantis/warehouse.tsp`](../../../ontology/mantis/warehouse.tsp)（`namespace Mantis.Warehouse`）— 存放地点与五级仓库空间与货位、库存预留（`InventoryReservation`）、上架移库、工场退料、仓库拣货作业（`WarehousePickJob`）、仓库发货（`WarehouseDispatch`）、库存台账与盘点调整
> - 通用基础：[`ontology/mantis/common.tsp`](../../../ontology/mantis/common.tsp)（`namespace Mantis.Common`）· [`global-design-conventions.md`](../../framework/global-design-conventions.md)（`GDC-001` ~ `GDC-008`）

---

## 一、设计总纲

本领域模型以 **活动（Activity）+ 参考状态台账（Reference）** 为核心骨架，完整覆盖从物料需求净算、请领与库存预留、仓区拣货、双模式发料、厂内配送到出入厂交接与库存过账的全链路协同作业。

### 1.1 五条设计原则

| # | 原则 | 含义 | 落地手段 |
| :-: | :--- | :--- | :--- |
| **P1** | **活动闭环确认** | 每个业务环节都是一个直接处理「物料、批号、质量等级、数量、库位/地点」的活动事件；协同交接类活动由收发双方在**同一活动实例**上完成发出、初收、核实与差异处理，不再相互回签确认凭证 | 协同活动统一内嵌 `HandoverDispatchFields` + `HandoverReceiptFields` + `HandoverItemReceiptFields`；请领与拣货通过状态机与预留台账闭环 |
| **P2** | **各记各账与显式溯源** | 各角色只记录本环节的自有业务事实；不重复抄录上游数据，且彻底消除多态万能关联（`GDC-004`），全部使用**显式外键**与只读值对象快照引用（`GDC-008`） | 下游明细存 `source…ItemId` 显式外键；需求来源 `DemandOrigin` 与流转性质只在来源起点记录；IQC 检验数据独立落入 `IqcInspection`；配送交接与库存凭证采用显式可空外键组 |
| **P3** | **事实锁定与追加修正** | 请领提交或交接发出后，发起方关键字段立即锁定；接收方核实后整项活动锁定。历史事实绝不覆盖，修正只能通过追加逆向活动或核实差异处理完成 | 生命周期状态机 + 分段写权限 + 只追加的 `ActivityEventLog` 日志（操作类型为 `ActivityOperation`）；余量撤回走逐级释放或 `closedQuantity` |
| **P4** | **派发 · 搬运 · 核收三方解耦** | 发起方（A）确定发往何处与发什么；配送方（C）只负责按工作方式搬运包装件、只核对件数；接收方（B）执行细数核收并触发库存过账 | 独立的 `InternalDelivery` / `InternalDeliveryHandover` 调度层，支持点对点、单点收集多点配送、多点收集统一配送三种厂内物流工作方式 |
| **P5** | **工序齐套预留与双模发料** | 上游按生产批次（$\text{PB}_u$）在各工场的开工期（$\text{SD}_{u\text{-}p}$）确定计划派达期（$\text{STA}$），按供给来源（仓库现货 / 新购 / WIP）精准请领并锁定库存预留；仓库拣货按仓库（$\text{SZ}_z$）合一计划与拣货，并支持**仓库发货区集结发料**与**仓区分区直发**双模式 | `InventoryReservation` 锁定可用库存；`WarehousePickJob` 一体化承载计划、拣货与小票编号（`tagNumber`）；`WarehouseDispatch.dispatchMode` 切换 `INTEGRATED` 与 `ZONE_DIRECT` |

### 1.2 三层角色协同序列（派发 · 搬运 · 核收）

```mermaid
sequenceDiagram
    participant A as 发起/派送方 (A)
    participant C as 厂内配送/AGV (C)
    participant B as 接收/核收方 (B)

    A->>A: 1. 汇集上游活动明细 · 拆分组装本环节活动 (DRAFT / PREPARING)
    A->>A: 2. 发出确认 (DISPATCHED，发起方字段锁定)
    alt 当面交收 (handoverMode = FACE_TO_FACE)
        A->>B: 3a. 直接交接，B 当场点件/点数初收
    else 经厂内配送交付 (handoverMode = INTERNAL_DELIVERY)
        A->>C: 3b. 取件交接：只核包装件数 (PICKED_UP → IN_TRANSIT)
        C->>B: 4b. 送达交付：只核包装件数 (HANDED_OVER)
    end
    B->>B: 5. 初收：填写 receivedPackageCount / receivedQuantity (RECEIVED)
    B->>B: 6. 核实：填写 verifiedQuantity，推算差异并选择处理方式 (VERIFIED，整项锁定并过账)
```

### 1.3 全链路活动骨架（需求 → 请领预留 → 拣货 → 双模发料 → 配送）

```mermaid
flowchart LR
    MR["MaterialRequirement<br/>(Stage 1: 结合 v1.2 算法展开需求与 STA)"] -->|"PMC 按供给来源拆分"| REQ["ProductionMaterialRequisition<br/>(Stage 2: PB_u → SF_p 现货/新购/WIP 请领)"]
    REQ -->|"现货请领写入预留"| RES["InventoryReservation<br/>(锁定仓区/批次 Available Qty)"]
    REQ -->|"中央办公室按仓区 SZ_z 分派"| PICK["WarehousePickJob<br/>(Stage 3: 计划 + 拣货 + 小票编号)"]
    PICK -->|"模式 A: 2.3 移交仓库发货区核收"| WDA["WarehouseDispatch (INTEGRATED)<br/>(Stage 4a: 发货区集结 → 单一 SF)"]
    PICK -->|"模式 B: 2.4b 仓区就地装车"| WDB["WarehouseDispatch (ZONE_DIRECT)<br/>(Stage 4b: 仓区 SZ_z → 单一 SF)"]
    WDA -->|"单点多配 / 点对点"| DLV["InternalDelivery<br/>(Stage 5: 厂内配送交接)"]
    WDB -->|"点对点 / 多点统配"| DLV
```

---

## 二、全景空间布局与标准活动矩阵

### 2.1 工厂平面空间布局与活动交互全景图

```mermaid
flowchart TB
    subgraph EXTERNAL["厂外区域 (External World)"]
        EXT_VENDOR["供应商 / 外发加工商 / 外判商 / 集团兄弟厂"]
    end

    subgraph FACTORY["工厂园区物理边界 (Factory Premises)"]
        direction TB
        subgraph GATE["工厂大门 · 物流部"]
            GATE_IN["物流 · 收货级<br/>点大数 (件数/毛重) · 入厂登记 · 对内派送"]
            GATE_OUT["物流 · 发货级<br/>接收工场直交/仓库转运 · 复核装车出厂"]
        end
        subgraph PMC_ZONE["生产管理与物控中心 (PMC / PPC · MRP)"]
            PMC_OFFICE["生产计划与物料控制<br/>物料需求净算 (MR) · 生产物料请领与预留"]
        end
        subgraph IQC_ZONE["品质保证部"]
            IQC_ROOM["IQC 品检室<br/>点细数核收 · 抽样检验 · 评定质量等级与派送"]
        end
        subgraph SHOP_FLOOR["生产部 · 工场"]
            PROD_LINE["各工场 / 部门仓<br/>点细数核收 · 投料与中途件外发直交 · 余料/次品退仓"]
        end
        subgraph DELIVERY_ZONE["厂内物流配送 (Internal Delivery)"]
            INT_DLV["厂内配送 (Internal Delivery)<br/>点对点 · 单点收集多点配送 · 多点收集统一配送"]
        end
        subgraph WAREHOUSE["生产物料仓"]
            direction LR
            WH_RECEIPT["仓库收货区<br/>点细数核收 · 批号赋码 · 发起上架移库"]
            WH_STOCK["仓库存储区<br/>各仓库货架 · 扫码上架 · 拣货贴票 · 分区直发"]
            WH_DISPATCH["仓库发货区<br/>逐袋扫物料小票核收 · 跨仓区集结归集发料"]
            WH_OFFICE["中央办公室<br/>接收生产物料请领 · 统筹批次预留 · 分派拣货发料"]
        end
    end

    EXT_VENDOR -->|"1.1 送货进厂 (ExternalDelivery)"| GATE_IN
    GATE_IN -->|"1.2a 入仓 (InboundDispatch)"| WH_RECEIPT
    GATE_IN -->|"1.2b 送检 (InboundDispatch)"| IQC_ROOM
    GATE_IN -->|"1.2c 直发工场·含外发回厂 (InboundDispatch)"| PROD_LINE
    IQC_ROOM -->|"1.3a 分级入仓 (IqcDispatch)"| WH_RECEIPT
    IQC_ROOM -->|"1.3b 分级直发工场 (IqcDispatch)"| PROD_LINE
    WH_RECEIPT -->|"1.4 上架移库 (MaterialTransfer)"| WH_STOCK
    PROD_LINE -->|"1.5 余料/次品退仓 (MaterialReturn)"| WH_RECEIPT
    PMC_OFFICE -->|"2.1 生产物料请领与预留 (ProductionMaterialRequisition)"| WH_OFFICE
    WH_OFFICE -->|"2.2 分派拣货作业 (WarehousePickJob)"| WH_STOCK
    WH_STOCK -->|"2.3 拣货移交发货区 (Pick Handover)"| WH_DISPATCH
    WH_DISPATCH -->|"2.4a 仓库集结发料出库 (WarehouseDispatch)"| PROD_LINE
    WH_STOCK -.->|"2.4b 仓区直发工场 (WarehouseDispatch)"| PROD_LINE
    PROD_LINE -->|"3.1 工场外发直交大门 (ShopFloorDispatch)"| GATE_OUT
    WH_DISPATCH -.->|"3.1x 仓库例外转运交大门 (退货等)"| GATE_OUT
    GATE_OUT -->|"3.2 对外出厂 (OutboundDelivery)"| EXT_VENDOR
```

### 2.2 标准活动清单

| 路径 | 活动英文名 | 中文名称 | 编码前缀 | 活动形态 | 发起方 → 执行/接收方 | 本体实体 |
| :-: | :--- | :--- | :-: | :-: | :--- | :--- |
| 前置 | **Material Requirement** | 生产物料需求计算 | `MR` | 需求计划 | PMC / MRP 系统按销售批次与 $\text{PB}_u$ 展开 | `Mrp.MaterialRequirement` / `Item` |
| 1.1 | **External Delivery** | 送货进厂 | `EXD` | 协同交接 | 厂外合作方 → 物流·收货级 | `Logistics.ExternalDelivery` / `Item` |
| 1.2a/b/c | **Inbound Dispatch** | 入厂派送 | `IND` | 协同交接 | 物流·收货级 → 仓库收货区 / IQC / 工场 | `Logistics.InboundDispatch` / `Item` |
| 1.3 | **IQC Inspection** | 来料品检 | `IQC` | 品检作业 | IQC 品检室内部抽检与判定 | `Logistics.IqcInspection` |
| 1.3a/b | **IQC Dispatch** | 品检派送 | `IQD` | 协同交接 | IQC 品检室 → 仓库收货区 / 工场 | `Logistics.IqcDispatch` / `Item` |
| 1.4 | **Material Transfer** | 库内移库 | `MTR` | 协同交接 | 仓库收货区 → 仓区货架（或库内移位） | `Warehouse.MaterialTransfer` / `Item` |
| 1.5 | **Material Return** | 物料退料 | `MRN` | 协同交接 | 工场（或发货区预建超发退回）→ 仓库收货区 | `Warehouse.MaterialReturn` / `Item` |
| 2.1 | **Production Material Requisition** | 生产请领 | `PMR` | 请领需求 | PMC → 仓库中央办公室（面向 $\text{PB}_u \rightarrow \text{SF}_p$） | `Mrp.ProductionMaterialRequisition` / `Item` |
| 2.2 / 2.3 | **Warehouse Pick Job** | 仓库拣货 | `PKJ` | 拣货与区内移交 | 中央办公室分派 → 仓库 $\text{SZ}_z$ 拣货贴票（→ 仓库发货区核收） | `Warehouse.WarehousePickJob` / `Item` |
| 2.4a/b · 3.1x | **Warehouse Dispatch** | 仓库发货 | `WD` | 协同交接 | 仓库发货区 / 仓库 $\text{SZ}_z$ → 工场（或例外 3.1x 交大门） | `Warehouse.WarehouseDispatch` / `Item` |
| 3.1 | **Shop Floor Dispatch** | 工场派送 | `SFD` | 协同交接 | 各工场 → 工厂大门（物流·发货级，用于中途件/自造配件外发直交） | `Logistics.ShopFloorDispatch` / `Item` |
| 3.2 | **Outbound Delivery** | 对外出厂 | `OBD` | 协同交接 | 物流·发货级 → 厂外合作方（承接工场直交及采购例外/伸延出厂） | `Logistics.OutboundDelivery` / `Item` |
| — | **Internal Delivery** | 厂内配送 | `IDV` | 配送搬运 | 厂内物流人员 / 转运车辆跨区搬运交接 | `Logistics.InternalDelivery` / `Handover` |

### 2.3 角色 × 活动参与矩阵

| 角色（01 全景图节点） | 接收 / 核收（作为 B） | 发起 / 执行（作为 A） | 自有领域核心数据 / 责任 |
| :--- | :--- | :--- | :--- |
| 物流·收货级 | `ExternalDelivery`（点大数） | `InboundDispatch` | 外部参考号录入、按质检策略与外发回厂流向分派 |
| IQC 品检室 | `InboundDispatch`（1.2b 点细数） | `IqcInspection`、`IqcDispatch` | 抽样数、不良数、破坏消耗 `consumedSampleQuantity`、质量分级 |
| 仓库收货区 | `InboundDispatch`（1.2a）、`IqcDispatch`（1.3a）、`MaterialReturn`（1.5） | `MaterialTransfer`（1.4） | 按平台发号规则生成临时批号、建议上架库位匹配（本区不设库位） |
| 生产部·工场 | `InboundDispatch`（1.2c）、`IqcDispatch`（1.3b）、`WarehouseDispatch`（2.4a/2.4b） | `MaterialReturn`（1.5 退仓）、`ShopFloorDispatch`（3.1 外发直交大门） | 核实到料、确认 `OVER_DISPATCH_RETURN`、登记无编码中途件工序外发 |
| PMC / PPC（MRP） | 生产批次 `ProductionBatch` 与排期 $\text{SD}_{u\text{-}p}$ | `MaterialRequirement`、`ProductionMaterialRequisition`（2.1） | 净算需求与 $\text{STA}$、锁定仓库现货/新购/WIP 预留、审批余量关闭 |
| 仓库中央办公室 | `ProductionMaterialRequisition`（2.1 接收） | `WarehousePickJob`（2.2 分派）、统筹集结发料 | 按仓库 $\text{SZ}_z$ 合并请领、监控预留履行与跨仓区集结进度 |
| 仓库存储区（仓库 $\text{SZ}_1 \dots \text{SZ}_n$） | `MaterialTransfer`（1.4 上架核实）、`WarehousePickJob`（2.2 接收执行） | 现场扫码拣货贴小票、`WarehouseDispatch`（2.4b 分区直发） | 绑定实际货架库位 `actualWarehouseSpace`、短拣即时释放、分区直发装车 |
| 仓库发货区 | `WarehousePickJobItem`（2.3 逐袋扫物料小票核收） | `WarehouseDispatch`（2.4a 集结发料 / 3.1x 例外转运）、预建超发退料 | 跨仓区按工场/请领归集齐套出库、记录大件超发可退回量（本区不设库位） |
| 物流·发货级 | `ShopFloorDispatch`（3.1）、`WarehouseDispatch`（3.1x）、来料/品检退换直转 | `OutboundDelivery`（3.2） | 核实直交/例外来货、承运商信息录入、装车出厂与外部回签差异处理 |
| 厂内配送人员 | — | `InternalDelivery` / `InternalDeliveryHandover` | 三种配送模式搬运，两端只核包装件数（不接触物料明细） |

---

## 三、通用活动模型

### 3.1 四类活动形态对比

| 维度 | 需求与请领活动<br>(`MaterialRequirement`、`ProductionMaterialRequisition`) | 仓库拣货作业<br>(`WarehousePickJob`) | 协同交接活动<br>(`ExternalDelivery`、`InboundDispatch`、`IqcDispatch`、`MaterialTransfer`、`MaterialReturn`、`WarehouseDispatch`、`ShopFloorDispatch`、`OutboundDelivery`) | 厂内配送活动<br>(`InternalDelivery`) |
| :--- | :--- | :--- | :--- | :--- |
| **核心职责** | 表达需求数量、$\text{STA}$ 计划派达期与供给来源预留 | 合一承载仓库 $\text{SZ}_z$ 拣货计划、现场拣货、小票编号与发货区核收 | 跨存放地点/区域的实物转移，记录发出、初收、核实与差异 | 跨节点物理搬运与包装件数交接 |
| **接收方动作** | 确认接收（`acceptedAt` / `acceptedBy`） | 拣货确认（`pickedAt`）→ 仓库发货区逐袋扫码核收（`dispatchZoneVerifiedAt`） | 初收（`receivedQuantity`）+ 核实（`verifiedQuantity`） | 取件确认 + 送达交付确认 |
| **是否过账** | **否**（`ProductionMaterialRequisition` 仅触发 `InventoryReservation` 预留，不改物理账面余额） | **库位级扣减**：拣货出架扣减货架可用量；内部作业不改变仓库总余额 | **是**（核实/初收驱动 `MaterialTransferJournal`，见第七章） | **否** |
| **修正机制** | 关闭未履行余量（`closedQuantity`）或释放预留 | `PLANNED` 可作废释放；拣货少拣自动释放差额回请领池 | 不可篡改已发出数；只能作废未流转活动、差异处理、补发或反向退料 | 交接件数不符记 `EXCEPTION` |

### 3.2 字段组（Mixins）与写权限分段

在 [`logistics.tsp`](../../../ontology/mantis/logistics.tsp) 中通过 TypeSpec spread 统一复用字段组：

| 段 | 字段组 / 模型 | 核心字段 | 写入方 | 可写窗口 |
| :--- | :--- | :--- | :--- | :--- |
| 请领提交段 | `RequisitionSubmissionFields` | `submittedAt`、`submittedBy`、`priority`、`scheduledArrivalDate`、`requiredAt`、`remark` | 请领发起方 | `DRAFT` |
| 请领接收段 | `RequisitionAcceptanceFields` | `acceptedAt`、`acceptedBy` | 中央办公室 / 接收方 | `SUBMITTED` |
| 请领余量关闭 | `RequisitionItemClosingFields` | `closedQuantity`、`closeReason` | 审批/发起方 | `SUBMITTED` 之后（仅未分派余量） |
| 交接发出段（A） | `HandoverDispatchFields` | `dispatchedAt`、`dispatchedBy`、`handoverMode`、`packageCount`、`grossWeight` | 发起方 | `DRAFT` / `PREPARING` |
| 配送交付段（C） | `InternalDelivery` / `InternalDeliveryHandover` | `deliveryMode`、`carrierName`、`pickedUpAt`、`handedOverAt`、`packageCount` | 配送员 + 双方交接确认人 | `DISPATCHED` → `RECEIVED` |
| 交接核收段（B） | `HandoverReceiptFields` / `HandoverItemReceiptFields` | `receivedAt`、`receivedPackageCount`、`receivedQuantity`、`verifiedAt`、`verifiedQuantity`、`discrepancyResolution` | 接收方 | `DISPATCHED` / `IN_TRANSIT` / `RECEIVED` |
| 生命周期日志 | `*LifecycleFields` / `ActivityEventLog` | `requisitionStatus` / `activityStatus` / `pickJobStatus`、`eventLogs`（`operation: ActivityOperation`） | 系统追加 | 全程只增不改 |

### 3.3 状态机

**1. 物料请领状态（`RequisitionStatus`）**：

```mermaid
stateDiagram-v2
    [*] --> DRAFT: 创建请领
    DRAFT --> SUBMITTED: 提交请领并锁定预留
    SUBMITTED --> ACCEPTED: 中央办公室接收确认
    ACCEPTED --> IN_PREPARATION: 分派首条拣货作业
    IN_PREPARATION --> COMPLETED: 全部余量已发料核实
    IN_PREPARATION --> CLOSED: 剩余未分派余量关闭
    DRAFT --> CANCELLED: 作废
    SUBMITTED --> CANCELLED: 作废并释放预留
    COMPLETED --> [*]
    CLOSED --> [*]
    CANCELLED --> [*]
```

**2. 仓库拣货作业状态（`PickJobStatus` 与 `PickItemStatus`）**：

- 作业头表 `PickJobStatus`：`DRAFT`（草拟）→ `ASSIGNED`（已分派）→ `PICKING`（拣货中）→ `COMPLETED`（已完成）/ `CANCELLED`（已作废）。
- 作业明细 `PickItemStatus`（单袋小票生命周期）：
  - `PLANNED`（待拣货，占用请领余量，未扣货架库存）
  - → `PICKED`（已拣货，现场扫小票与库位码拣货出架，扣减货架可用数，短拣差额自动释放回请领池）
  - → （若走集结发货模式）`DISPATCH_RECEIVED`（待发初收）→ `DISPATCH_VERIFIED`（待发核实，仓库发货区扫小票核收）
  - → `DISPATCHED`（已出库，已装入 `WarehouseDispatch` 发出；分区直发模式下可由 `PICKED` 直接进入 `DISPATCHED`）
  - `PLANNED` 状态下可直接 `CANCELLED`（已作废）并释放请领余量。

**3. 协同交接状态（`HandoverActivityStatus`）**：

```mermaid
stateDiagram-v2
    [*] --> DRAFT: 草拟
    DRAFT --> PREPARING: 备货中 (可选)
    DRAFT --> DISPATCHED: 已发出锁定
    PREPARING --> DISPATCHED: 已发出锁定
    DISPATCHED --> IN_TRANSIT: 配送取件
    DISPATCHED --> RECEIVED: 当面初收
    IN_TRANSIT --> RECEIVED: 配送交付 + 初收
    RECEIVED --> VERIFIED: 已核实并处理差异
    DRAFT --> CANCELLED: 作废
    PREPARING --> CANCELLED: 作废
    DISPATCHED --> CANCELLED: 作废 (未被下游引用且未初收)
    VERIFIED --> [*]
    CANCELLED --> [*]
```

### 3.4 库存预留守恒与防超发校验

**1. 仓库实时可用量守恒**：

$$\text{AvailableQuantity}(loc, subWh, bin, mat, lot, grade) = \text{quantity} - \text{reservedQuantity}$$

- 当 `ProductionMaterialRequisitionItem`（`supplySource = WAREHOUSE_STOCK`）提交时，写入 `InventoryReservation` 并原子递增对应台账的 `reservedQuantity`（允许在仓库层或具体批号层锁定；若未指定批号则按仓库汇总预留，拣货时指定批号再扣减）。
- 当拣货出库或请领余量关闭/取消时，同步核销（`fulfilledQuantity += qty`）或释放（`RELEASED`）预留数量。

**2. 活动拆分的防超发平衡校验**：

对于任意上游活动明细 `parent`（如 `MaterialRequirementItem`、`ProductionMaterialRequisitionItem`、`ExternalDeliveryItem`、`InboundDispatchItem`、`IqcDispatchItem`、`WarehousePickJobItem`、`ShopFloorDispatchItem`），其可分配上限 $\text{limit}(parent)$ 为：

$$\text{limit}(parent) = \begin{cases} verifiedQuantity & \text{协同交接活动明细（已核实）} \\ receivedQuantity & \text{协同交接活动明细（已初收未核实；点大数阶段取申报数 } quantity\text{）} \\ totalQuantity - closedQuantity & \text{需求明细（} MaterialRequirementItem\text{）} \\ quantity - closedQuantity & \text{请领明细（} ProductionMaterialRequisitionItem\text{）} \\ pickedQuantity & \text{拣货明细（已拣货出架）} \end{cases}$$

任意时刻下游未作废子明细的已分配合计必须满足：

$$\sum_{child \in children(parent),\ child \notin CANCELLED} \text{allocated}(child) \ \le\ \text{limit}(parent)$$

其中针对 `WarehousePickJobItem`：当 `pickItemStatus = PLANNED` 时 $\text{allocated}(child) = plannedQuantity$；一旦拣货确认进入 `PICKED` 及后续状态，$\text{allocated}(child) = pickedQuantity$（实际少拣时差额自动释放回 `ProductionMaterialRequisitionItem` 待拣池）。

### 3.5 一对一显式来源追溯与拆分 / 组装规则

1. **R1 显式单链外键（禁止多态关联 `GDC-004`）**：
   - 每条下游活动明细只通过显式命名外键指向唯一上游明细（如 `sourceMaterialRequirementItemId`、`sourceProductionMaterialRequisitionItemId`、`sourceWarehousePickJobItemId`）。
   - 多来源汇合节点（如 `OutboundDeliveryItem`、`MaterialTransferItem`、`InternalDeliveryHandover`、`MaterialTransferJournal`、`InventoryAdjustment`）采用**有限目标显式可空外键组**（例如 `OutboundDeliveryItem` 含 `sourceShopFloorDispatchItemId?`、`sourceWarehouseDispatchItemId?`、`sourceInboundDispatchItemId?`、`sourceIqcDispatchItemId?`，恰有一个非空），严禁使用 `documentType + documentId` 的万能弱引用。
2. **R2 拆分在明细级，合并在活动级**：
   - 上游一条请领明细可以按仓库 $\text{SZ}_z$、库位、批号、质量等级拆成多条 `WarehousePickJobItem`（即多个独立包装袋）；
   - 一张 `WarehousePickJob` 活动可合并来自多个不同 $\text{PB}_u$、不同 $\text{SF}_p$、不同 `ProductionMaterialRequisition` 的明细（只要同属一个仓库 $\text{SZ}_z$），在数据库层各自保持独立明细行与来源外键，在 UI 上支持按物料、批次或工场聚合汇总。
3. **R3 物料不变与来源不抄录（兼容无编码中途件 WIP）**：沿流转链若为标准/有编码物料则 `materialItem.id` 保持不变；针对生产过程中无独立物料编码的**中途件（c 类外发）**，`ShopFloorDispatchItem`、`OutboundDeliveryItem`、`ExternalDeliveryItem`、`InboundDispatchItem`、`IqcDispatchItem` 的 `materialItem` 允许为空，并可通过 `wipProcessDescription` + `productionBatch` + `unitOfMeasurement` 完整承载；`DemandOrigin`、`transferMaterialType`、`transferNature` 只在来源起点明细记录。
4. **R4 活动头表边界约束**：

| 活动实体 | 头表一致性硬边界 | 推荐组装维度 |
| :--- | :--- | :--- |
| `MaterialRequirement` | 同一 `modelId` 与销售批次 / 生产批次（$\text{PB}_u$） | 按单个生产批次整套 BoM + $\text{STA}$ 生成 |
| `ProductionMaterialRequisition` | 同一生产批次 $\text{PB}_u$ 与目标收货工场（$\text{SF}_p$） | 按 $\text{PB}_u$ / 供给来源 / $\text{STA}$ 窗口分组 |
| `WarehousePickJob` | 同一 `storageLocation` 与单一 **`warehouseZone`（$\text{SZ}_z$）** | 跨多个请领、多个 $\text{PB}_u$、多个 $\text{SF}_p$ 合并为单仓区一次拣货作业 |
| `WarehouseDispatch` | 同一 `dispatchMode`、发货地点与单一 **`receivingStorageLocation`（如单一 $\text{SF}_p$ 或大门）** | 集结模式（2.4a）跨仓区汇集同工场请领；分区直发（2.4b）按单一 $\text{SZ}_z \rightarrow \text{单一}\ \text{SF}_p$ 发出 |
| `ShopFloorDispatch` | 同一发出工场与同一收货大门（`FACTORY_GATEHOUSE`） | 按外发批次、加工商或 `outboundType` 组装 |
| `InternalDelivery` | 同一 `deliveryMode`、配送员/车辆与趟次 | 支持点对点、单点收集多点配送、多点收集统一配送三种工作方式 |
| `InboundDispatch` / `IqcDispatch` | 同一收货存放地点 | 按收货方、质量等级或送检去向组装 |
| `MaterialTransfer` | 同一仓库存放地点 | 按目标仓库或建议上架库位组装 |
| `MaterialReturn` | 同一退料工场、同一收货仓库、同一 `returnType` | 按退料性质或原 `WarehouseDispatch` 组装 |
| `OutboundDelivery` | 同一最终外部收货方 | 按出厂车次组装 |

### 3.6 单号与条码/二维码规范（遵守 `GDC-006`）

| 对象 | 编码格式 | 持久化字段 | 扫码载荷（运行时按需生成） | 用途 |
| :--- | :--- | :--- | :--- | :--- |
| 通用活动 | `{前缀}-{yyMMdd}-{流水}`，如 `WD-261117-0001` | `*Number` | `{前缀}:{活动号}` | 扫码打开活动、配送取件与交付确认 |
| 物料小票（`WarehousePickJobItem`） | `TAG-{yyMMdd}-{流水}`，如 `TAG-261117-0001` | **`tagNumber`**（**严禁存 URL**） | 运行时拼接 `https://{host}/trace/tags/{tagNumber}` | 一码三用：通用溯源至请领与生产批次；存储区拣货扫小票+库位码；仓库发货区/工场逐袋扫码核收 |
| 库位 | `WarehouseSpace.code`，如 `HW-A-01-03` | `code` | `BIN:{code}` | 上架落位 / 现场推车拣货绑定货架库位 |
| 采购批号 | 供应商批号或系统自动生成的临时批号 | `lotNumber` | `LOT:{stockNumber}\|{lotNumber}` | 校验物料品种与电镀/来料炉批防混 |

---

## 四、各角色与活动详细设计

### 4.1 物流 · 收货级（`ExternalDelivery` → `InboundDispatch`）

- **1.1 送货进厂（`ExternalDelivery`）**：外部合作方凭纸质送货单交货，收货级录入 `senderReferenceNumber`、`senderParty` 及申报明细（含采购批号 `lotNumber`、申报数量 `quantity`、`demandOrigin`；若对应新购预留请领行，可同时绑定 `boundRequisitionItemId`）。大门现场只**点大数**（`receivedPackageCount`、`receivedGrossWeight`），置状态为 `RECEIVED`。
- **1.2 入厂派送（`InboundDispatch`）**：按物料检验政策快照 `isInspectionRequired` 拆分为三路去向：
  - `1.2a` 免检入仓：发往仓库收货区（`qualityGrade = GOOD`）；
  - `1.2b` 送检：发往 IQC 品检室（`qualityGrade = UNCLASSIFIED`）；
  - `1.2c` 免检直发工场：直接派往目标工场（`qualityGrade = GOOD`）。
- **结单核实**：所有下游 `InboundDispatchItem` / `IqcDispatchItem` 核实完毕后，收货级汇总实收数量回填 `ExternalDeliveryItem.verifiedQuantity`，与供应商申报数比对得出差异并选定 `DiscrepancyResolution`。

### 4.2 IQC 品检室（`IqcInspection` → `IqcDispatch`）

- **核收（1.2b）**：对 `InboundDispatch` 点细数写入 `receivedQuantity` / `verifiedQuantity`。
- **抽检记录（`IqcInspection`）**：挂接 `inboundDispatchItemId`，记录 `samplingQuantity`、`defectiveSampleQuantity`、`consumedSampleQuantity`（破坏性抽检消耗，不随下游流出）、检验结论 `IqcInspectionResult` 与附件。
- **品检派送（1.3 `IqcDispatch`）**：按评定后的 `QualityGrade`（如良品 `GOOD`、次品 `DEFECTIVE`、废品 `RUINED`）及去向（`1.3a` 仓库收货区 / `1.3b` 直发工场）拆分。强制执行定量平衡校验：

$$\sum \text{IqcDispatchItem.quantity} + \text{IqcInspection.consumedSampleQuantity} = \text{InboundDispatchItem.verifiedQuantity}$$

### 4.3 仓库收货区（`MaterialTransfer` 上架）

- 仓库收货区不设货架库位，负责接收 `InboundDispatch`（1.2a）、`IqcDispatch`（1.3a）、`MaterialReturn`（1.5），点细数核实；无供应商批号时按平台发号规则自动生成临时批号（后续替换为正式批号记入系统审计日志）。
- 发起 **1.4 库内移库（`MaterialTransfer`）**，按同物料同批号同等级既有库位优先、否则默认库位（`MaterialItemWarehouseSpaceAssignment`）给出 `suggestedWarehouseSpace`。存储区人员扫货架库位码 `BIN:` 确认 `targetWarehouseSpace` 完成上架过账。

### 4.4 生产部 · 工场（核收、`MaterialReturn` 退料与 `ShopFloorDispatch` 外发直交）

- **核收**：接收 `InboundDispatch`（1.2c，含新购免检与外发加工回厂）、`IqcDispatch`（1.3b）及 `WarehouseDispatch`（2.4a / 2.4b），点件初收后点细数核实。
- **1.5 物料退料（`MaterialReturn`）**区分两类 `MaterialReturnType`：
  1. **`OVER_DISPATCH_RETURN`（超发退料）**：针对整张醋酸纤维板料、长棒材等无法在库内裁切的大件物料，仓库发货时整件发出并在 `WarehouseDispatchItem` 记录 `returnableOverDispatchQuantity`，同步**由仓库预建一张 `MaterialReturn`**（关联 `sourceWarehouseDispatchId` 与明细 ID）。工场裁切后把余料退回仓库收货区时免再发起，由收货区直接在该预建活动上实测点细数核实；
  2. **`WORKSHOP_RETURN`（工场退料）**：工场发现制程不良品、错料或完工余料时，主动发起并提交 `MaterialReturn`，发往仓库收货区核收上架（次品进入隔离库位）。
- **3.1 工场直交派送（`ShopFloorDispatch`）**：
  - 针对**生产过程中的外发加工**——包含 **(a) 自造配件成形后外发电镀 / PVD** 与 **(c) 中途件跨工序外发加工**——工场发出的半成品/自造配件**不回收入生产物料仓**，而是由工场直接发起 `ShopFloorDispatch`，经由大门收发室（`FACTORY_GATEHOUSE`）直交出厂。
  - 明细兼容两种载体：有物料编码的自造配件填写 `materialItem`；无独立物料编码的工序间中途件可空 `materialItem`，通过 `wipProcessDescription` + `productionBatch` + `unitOfMeasurement` 精准标识。

### 4.5 MRP 净算与 PMC / PPC（`MaterialRequirement` → `ProductionMaterialRequisition`）

1. **Stage 1 `MaterialRequirement`（生产物料需求计算）**：结合 [`mrp-algorithm-v1.2-with-leftover.md`](../mrp/mrp-algorithm-v1.2-with-leftover.md)，基于最新 `BillOfMaterial`（含 `consumingShopFloor`）、成品库存、多档 `WipInventory`（含 `WipInventoryComponent`）、可用余料 `leftoverQuantity`、工艺损耗与定量损耗，得出 `inputQuantity`（生产投量），对自造配件按选定 `CustomMadeFormulation` 二次穿透展开基础原料（不叠乘第二道损耗），再叠加 `extraQuantity` 得 `totalQuantity`（总需量）；若已绑定 `ProductionBatch`，拉取对应工场排期 $\text{SD}_{u\text{-}p}$ 写入 `scheduledArrivalDate`（$\text{STA} = \text{SD}_{u\text{-}p}$）。
2. **Stage 2 `ProductionMaterialRequisition`（生产物料请领与预留）**：
   - 隶属 `Mantis.Mrp`，**严格面向单个生产批次 $\text{PB}_u$ 发往使用工场 $\text{SF}_p$ 的生产备料**（不包含工场外发加工与采购退换货）。
   - 通过 `supplySource` 区分三种供给来源：
     - **`WAREHOUSE_STOCK`（仓库现货）**：提交请领时在 `InventoryReservation` 写入预留记录，递增 `InventoryLedgerBalance.reservedQuantity`（可选锁定指定批号 `[Purchase Lot]`）；
     - **`NEW_PURCHASE`（新购来料）**：绑定采购批号，待 `ExternalDelivery` 进厂时关联 `boundRequisitionItemId`；
     - **`WIP_STOCK`（在制品库）**：引用 `WipStockReference`（$\text{Pdt}_x\text{-WIP}_{(i)}$、`Structure`、`Submitting SF`），锁定 `WipInventory.reservedQuantity` 安排续产交接。

> **采购延伸与例外说明**：新购配件入厂后先外发预处理属于**采购场景（Purchase）的伸延（Extension）**；**采购退货 / 换货**属于**采购场景的例外情况（Exception）**。两者均在采购场景主体定形后附加，直接由来料侧或仓库例外分支进入 `OutboundDelivery`，不使用 `ProductionMaterialRequisition`。

### 4.6 仓库中央办公室、存储区与仓库发货区（`WarehousePickJob` + `WarehouseDispatch`）

#### 1. 中央办公室（统筹与分派）

- 接收来自 PMC 的 `ProductionMaterialRequisition`；按 **所属仓库 $\text{SZ}_z$**（`WarehouseSpaceType.WAREHOUSE` / `ZONE`，如 `SZ1` 五金配件仓、`SZ2` 胶件鼻托仓、`SZ4` 板料仓）汇总多张请领与多批次 $\text{PB}_u$ 的缺口，分派 **2.2 仓库拣货（`WarehousePickJob`）** 至对应仓库。

#### 2. 仓库存储区（各仓库 $\text{SZ}_1 \dots \text{SZ}_n$：`WarehousePickJob` 拣货 & `ZONE_DIRECT` 分区直发）

- **打票与现场扫码拣货**：每条 `WarehousePickJobItem` 对应一个实物小包装袋与唯一 `tagNumber`（小票编号）。拣货员推车到货架后：
  1. 先扫小票二维码（解析 `tagNumber` 带出物料、计划数 `plannedQuantity`、目标 $\text{SF}_p$ 与 $\text{PB}_u$）；
  2. 再扫货架库位码 `BIN:{code}` 绑定 `actualWarehouseSpace`（必要时扫批号 `LOT:` 校验防混）；
  3. 确认拣货数 `pickedQuantity`（置 `pickItemStatus = PICKED`），即时扣减该库位/批次可用余额并核销对应 `InventoryReservation`；
  4. **现场短拣自动释放**：若实盘数量不足（`pickedQuantity < plannedQuantity`），现场录入拣货数与 `shortageReason`，差额立即自动释放回 `ProductionMaterialRequisitionItem` 待拣池，不卡死已装袋部分。
- **2.4b 分区直发模式（`WarehouseDispatchMode.ZONE_DIRECT`）**：当该仓库独立承载某一工场（如 $\text{SZ}_1 \rightarrow \text{SF}_2$、$\text{SZ}_3 \rightarrow \text{SF}_3$）的发料任务、无需跨仓区集结时，存储区人员在拣货完成后可直接生成 `dispatchMode = ZONE_DIRECT`、`dispatchingSubWarehouse = SZz` 的 `WarehouseDispatch` 活动就地装车发出。

#### 3. 仓库发货区（2.3 跨区核收 & `INTEGRATED` 集结发料 / `3.1x` 例外转运）

- 仓库发货区不设货架库位，专门承担跨仓库的齐套归集与出库发料：
- **2.3 逐袋扫码核收**：对于需要跨多个仓库集结齐套的物料（如 $\text{SZ}_1 + \text{SZ}_2 + \text{SZ}_4 \rightarrow \text{SF}_1$），各仓区将拣好的小包装袋移交至仓库发货区，发货员逐袋扫描 `tagNumber` 核收（写入 `dispatchZoneReceivedQuantity` / `dispatchZoneVerifiedQuantity`，置 `DISPATCH_VERIFIED`）。
- **2.4a 集结发料与 3.1x 例外转运（`WarehouseDispatchMode.INTEGRATED`）**：以**单一目标收货地点（`receivingStorageLocation`）**为硬边界，将来自多个仓库的已核收 `WarehousePickJobItem` 按 $\text{PB}_u$ / `ProductionMaterialRequisition` 归集装入同一张 `WarehouseDispatch` 发往工场（2.4a）；在仓库退仓还厂或采购退换货出库等例外场景下（3.1x），亦可发往工厂大门物流·发货级。

### 4.7 物流 · 发货级（`OutboundDelivery`）与厂内配送（`InternalDelivery`）

- **3.2 对外出厂（`OutboundDelivery`）**：物流·发货级是全厂对外实物出厂的唯一收口，承接来自工场的 `3.1 ShopFloorDispatch`（生产外发 `(a)`/`(c)`，主干）、来自仓库的 `3.1x WarehouseDispatch`（仓库退换/例外转出），以及来料直退/预加工转出的 `InboundDispatch` / `IqcDispatch`。明细通过 **4 个显式可空外键**（`sourceShopFloorDispatchItemId?`、`sourceWarehouseDispatchItemId?`、`sourceInboundDispatchItemId?`、`sourceIqcDispatchItemId?`）精准回溯上游；外部收货方纸质回签后由发货级补录核实数与差异处理。
- **厂内配送（`InternalDelivery` + `InternalDeliveryHandover`）**：
  - 覆盖所有 `handoverMode = INTERNAL_DELIVERY` 的活动（`InboundDispatch`、`IqcDispatch`、`MaterialReturn`、`WarehousePickJob` 跨区移交、`WarehouseDispatch`、`ShopFloorDispatch`），通过 `InternalDelivery.deliveryMode` 统一抽象全厂三种内部物流工作方式：
    1. `POINT_TO_POINT`（**点对点配送**，`1 → 1`：单一起点直达单一终点，如单个仓库 $\text{SZ}_1 \rightarrow \text{SF}_1$、大门送检 IQC、工场外发直交大门）；
    2. `SINGLE_PICKUP_MULTI_DELIVERY`（**单点收集，多点配送**，`1 → N`：单一起点一次装车分送多个终点，如仓库发货区发车派送 $\text{SF}_1, \text{SF}_2, \text{SF}_3$、单仓区发多工场、大门一次收集分送多部门）；
    3. `MULTI_PICKUP_UNIFIED_DELIVERY`（**多点收集，统一配送**，`M → 1` / `M → N`：巡游多个起点收集包裹后统一配送至单点或多站终点，如收集多仓区 `WarehousePickJob` 拣货袋移交仓库发货区 `2.3`、多区 $\text{SZ}_1 \rightarrow \text{SZ}_3 \rightarrow \text{SZ}_4$ 分区直发巡游交付 $\text{SF}_2, \text{SF}_3$、多工场退料统一回仓、多工场外发统一送达大门）。
  - `InternalDeliveryHandover` 在 `sequence` 之外可选提供 **`pickupSequence`**（取件站点顺序）与 **`deliverySequence`**（送达站点顺序），并通过 **6 个显式可空外键**（`inboundDispatchId?`、`iqcDispatchId?`、`materialReturnId?`、`warehouseDispatchId?`、`shopFloorDispatchId?`、`warehousePickJobId?`）精准锚定所搬运的活动，交接全程只核包装件数。

---

## 五、端到端实战场景

### 5.1 生产备料、库存预留、集结发料与分区直发全链路

沿用眼镜制造真实物料样本推演五阶段完整闭环：

| 生产批次 ($\text{PB}_u$) | 产品型号 | 物料清单与使用工场 ($\text{SF}_p$) | 计划开工日 ($\text{SD}_{u\text{-}p} = \text{STA}$) | 供给来源 (`supplySource`) | 所属仓库 |
| :--- | :--- | :--- | :-: | :--- | :-: |
| **`PB1`** (`HH26-2382`) | `GH20006` | `HN01945.1` 左铰链 (`1,238 件`)、`HN01945.2` 右铰链 (`1,238 件`)、`TR06221.2` 右角花 (`62 件`) → **装配一场 (`SF1`)** | `2026-11-18` | `WAREHOUSE_STOCK` | `SZ1`（五金配件仓） |
| **`PB2`** (`AA26-1530`) | `GJ15725` | `SW00891` 316L 加胶螺丝 (`100 件`) → **`SF1`**；`WA00202` T形介子 (`200 件`) → **装配二场 (`SF2`)** | `2026-11-18` | `WAREHOUSE_STOCK` | `SZ1`、`SZ2`（胶件仓） |
| **`PB3`** (`GM20910`) | `GM20910` | 在库通用白身 WIP `WIP-GM20910-U` (`42 副`) 唤醒续产 + 补 `TR05357` 圆角花 (`42 件`) → **`SF2`** | `2026-11-19` | `WIP_STOCK` + `WAREHOUSE_STOCK` | 焊架线 / `SZ1` |
| **`PB4`** (`MH26-1086`) | `GH21033` | `EP07786.1/.2` 左右装头 (`各 80 件`) → **装配三场 (`SF3`)**；`CL15397` 红花板料 (`1.5 块`) → **开料场 (`SF4`)** | `2026-11-20` | `WAREHOUSE_STOCK` | `SZ1`、`SZ4`（板料仓） |

1. **Stage 1 & Stage 2（需求与三源请领预留）**：
   - 系统结合余料与工艺损耗为 `PB1~PB4` 生成 4 份 `MaterialRequirement`，确定各工场 $\text{STA}$。
   - PMC 提交 `ProductionMaterialRequisition`：`WAREHOUSE_STOCK` 物料在 `InventoryReservation` 中按 $\text{PB}_u$ 锁定 `SZ1`、`SZ2`、`SZ4` 的 `Available Qty`；`PB3` 的 42 副白身架通过 `supplySource = WIP_STOCK` 引用 `WIP-GM20910-U`（`submittingShopFloor = 焊接工场`）直接调往 `SF2` 续产，已在 `WipInventoryComponent` 中的构件不再重复领料。
2. **Stage 3（`WarehousePickJob` 按仓库合并拣货）**：
   - 中央办公室为 `SZ1` 下达 1 份 `WarehousePickJob`（`PKJ-261117-0001`），整合 `PB1(SF1)`、`PB2(SF1)`、`PB3(SF2)`、`PB4(SF3)` 的全部五金明细。
   - 仓管员在 `HW-A-01-03` 批号 `PU836770` 扫 `TAG-261117-0001` 拣出 `HN01945.1` 997 件（同库位不足部分自动切至 `HW-A-01-04` 批号 `PU836771` 扫 `TAG-261117-0002` 拣出 241 件）；在 `HW-B-03-03` 拣取 `SW00891`（计划 100 件，实盘仅 80 件），现场录入 `pickedQuantity = 80` 并填短拣原因，差额 20 件即时释放回请领池改从备选批号 `PU838910` 补拣。
3. **Stage 4 & Stage 5（双模式发料与厂内配送）**：
   - **集结发货模式（`2.4a` + `SINGLE_PICKUP_MULTI_DELIVERY`）**：发往 `SF1` 的物料跨 `SZ1`（铰链/角花/螺丝）与 `SZ2`（胶件），全部移交至仓库发货区逐袋扫 `tagNumber` 核收后，组装为 `WD-261117-0001`（`dispatchMode = INTEGRATED`），连同同车其余工场发料单执行一趟 `SINGLE_PICKUP_MULTI_DELIVERY` 集中配送至 `SF1` 核实签收。
   - **分区直发 + 多点收集统一配送（`2.4b` + `MULTI_PICKUP_UNIFIED_DELIVERY`）**：`SF2` 的 `TR05357` 与 `SF3` 的 `EP07786` 均由 `SZ1` 分区直发（`WD-261117-0002`、`WD-261117-0003`，`dispatchMode = ZONE_DIRECT`），`SF4` 的板料由 `SZ4` 分区直发（`WD-261117-0004`）；厂内物流车执行一趟 `InternalDelivery`（`deliveryMode = MULTI_PICKUP_UNIFIED_DELIVERY`）依次到 `SZ1`、`SZ4` 取件（`pickupSequence = 1..2`），沿途统一交付 `SF2 → SF3 → SF4`（`deliverySequence = 1..3`）核收。

### 5.2 入厂收货、IQC 破坏抽检与新购预留直发

**样本**：供应商 **域士（`EXT-1480`）** 凭送货单 `XYD12609218` 交付 4 箱货物（28.5 kg）：`EP07786.1`（申报 162 件，批号 `PU840970`，需检）、`EP07786.2`（162 件，需检）、`TL18302`（800 对，免检）。

1. **1.1 `ExternalDelivery`**：收货级点大数（4 箱 / 28.5 kg），若 `EP07786.1` 关联了新购预留请领行则标记 `boundRequisitionItemId`。
2. **1.2 `InboundDispatch`**：免检 `TL18302` 经 `1.2a` 派至仓库收货区；需检 `EP07786.1/.2` 经 `1.2b` 派至 IQC 品检室。
3. **1.3 `IqcInspection` + `IqcDispatch`**：IQC 细点发现 `EP07786.1` 实到 160 件（短收 2 件）；抽检 20 件中做折弯破坏性消耗 `consumedSampleQuantity = 2`，全检挑出毛刺次品 8 件、良品 150 件。签发 `IqcDispatch`（`1.3a`）：`GOOD(150)` + `DEFECTIVE(8)`（严格满足 $150 + 8 + 2 = 160$）。
4. **1.4 `MaterialTransfer` 与结单**：收货区核收后发起上架移库（150 件良品上架至 `HW-A-01-05`；8 件次品锁入隔离库位 `ISO-01-01`）；大门收货级汇总核实数 160 对比申报 162，在 `ExternalDeliveryItem` 选择 `REPLENISH_BY_SENDER` 通知供应商补发 2 件。

### 5.3 生产外发加工直交出厂（`(c)` 中途件 / `(a)` 自造配件）与回厂闭环

**样本 A（最大宗 `(c)` 无编码中途件外发）**：生产批次 `PB-MH26-1086` 在磨房工场完成打磨后，将 `300 副` 半成品框送往外发厂 **Fukuoka（`EXT-1515`）** 委外电镀，完成后返厂直送下游加色/装配工场。  
**样本 B（`(a)` 有编码自造配件外发）**：工场成形自造配件 `EP07906.1`（39 件）、`EP07906.2`（45 件）直接外发委外电镀。两者**均不经过生产物料仓**。

```mermaid
sequenceDiagram
    participant ShopUp as 上游工场 (如磨房/配件线)
    participant Delivery as 厂内配送 (IDV)
    participant GateOut as 物流·发货级 (大门)
    actor Ext as Fukuoka (EXT-1515)
    participant GateIn as 物流·收货级 (大门)
    participant ShopDown as 下游工场 (如加色/装配)

    ShopUp->>GateOut: 3.1 发起 ShopFloorDispatch (外发直交大门，wipProcessDescription 或 materialItem + PB_u)
    ShopUp-->>Delivery: 若经厂内配送，InternalDeliveryHandover 仅核包装件数并锚定 shopFloorDispatchId
    GateOut->>Ext: 3.2 发起 OutboundDelivery (sourceShopFloorDispatchItemId) 装车出厂
    Ext-->>GateOut: 外发商收货回签，发货级补录核实数 (记入外部外发在手结存)
    Ext->>GateIn: 加工完毕随单 0001423 回厂 → 1.1 ExternalDelivery (SUBCONTRACT_RECEIPT)
    GateIn->>ShopDown: 1.2c InboundDispatch 直发下游工场（如需 IQC 则经 1.2b → 1.3b）
```

### 5.4 工场退料与整张 CA 板料超发预建 `MaterialReturn`

1. **超发退料（`OVER_DISPATCH_RETURN`）**：开料场 `SF4` 仅需 `CL15397` 红花板料 `1.5 块`，仓库因整张不可库内切割，在 `WarehouseDispatch`（`WD-261117-0004`）发出 `2 块`并填写 `returnableOverDispatchQuantity = 0.5`，系统同步预建 `MaterialReturn`（`MRN-261117-0001`，`quantity = 0.5`）。开料场退回半张好料时免再发起，收货区实测核实 `0.45 块`（锯缝损耗 `0.05` 选 `ACCEPT_AS_VERIFIED`）并经 `MaterialTransfer` 重新上架 `RM-D-01-01`。
2. **工场退料（`WORKSHOP_RETURN`）**：装配一场发现 `TR06221.2` 有 5 件电镀起泡不良，主动发起 `MaterialReturn`（`MRN-261117-0002`，`qualityGrade = DEFECTIVE`），仓库收货区核实后移入隔离库位 `ISO-01-01`。

---

## 六、全链路追溯与齐套查询

### 6.1 向上追溯（任意执行明细 → 生产批次与 BoM）

全部依托强类型显式外键单链递归，无多态歧义：

- **生产发料与齐套链路**：
  `WarehouseDispatchItem.sourceWarehousePickJobItemId` → `WarehousePickJobItem.sourceProductionMaterialRequisitionItemId` → `ProductionMaterialRequisitionItem.sourceMaterialRequirementItemId` → `MaterialRequirementItem.sourceBillOfMaterialItemId`（同时携带 `MaterialRequirement.productionBatch` 与 `DemandOrigin`）。
- **外发直交与出厂链路**：
  `OutboundDeliveryItem` 通过显式可空外键组回溯：`sourceShopFloorDispatchItemId` → `ShopFloorDispatchItem`（携带 `productionBatch` 与 `wipProcessDescription`）、`sourceWarehouseDispatchItemId` → `WarehouseDispatchItem`，或来料退换货链路 `sourceInboundDispatchItemId` / `sourceIqcDispatchItemId`。
- **入厂与品检链路**：
  `MaterialTransferItem` →（`sourceIqcDispatchItemId` → `IqcDispatchItem.sourceInboundDispatchItemId` / `sourceInboundDispatchItemId`）→ `InboundDispatchItem.sourceExternalDeliveryItemId` → `ExternalDeliveryItem.demandOrigin`（或 `boundRequisitionItemId`）。

### 6.2 向下追溯（生产物料需求 → 请领 → 拣货 → 发料）

```sql
-- 查询某条生产物料需求明细 (MaterialRequirementItem) 的全链路履行实况
SELECT mrq_item.id                       AS requisition_item_id,
       mrq_item.supply_source,
       mrq_item.quantity                 AS requested_quantity,
       pkj_item.material_tag_code,
       pkj_item.pick_item_status,
       pkj_item.planned_quantity,
       pkj_item.picked_quantity,
       wd_item.quantity                  AS dispatched_quantity,
       wd_item.verified_quantity         AS shop_floor_verified_quantity
FROM production_material_requisition_items mrq_item
LEFT JOIN warehouse_pick_job_items pkj_item
       ON pkj_item.source_production_material_requisition_item_id = mrq_item.id
      AND pkj_item.pick_item_status <> 'CANCELLED'
LEFT JOIN warehouse_dispatch_items wd_item
       ON wd_item.source_warehouse_pick_job_item_id = pkj_item.id
WHERE mrq_item.source_material_requirement_item_id = :materialRequirementItemId;
```

### 6.3 请领与工序级齐套度判定

$$\text{请领明细已送达}(r) = \sum_{w \in \text{WarehouseDispatchItem}(r)} w.verifiedQuantity$$

$$\text{请领明细齐套完成} \iff r.quantity - r.closedQuantity - \text{已送达}(r) \le tolerance_r$$

- 对工场直交外发活动（`ShopFloorDispatch` → `OutboundDelivery`）：第一站（工场 → 大门发货级）以 `ShopFloorDispatchItem.verifiedQuantity` 判定；最终外部送达以 `OutboundDeliveryItem.verifiedQuantity` 判定。
- 按 `ProductionMaterialRequisitionItem.scheduledArrivalDate`（$\text{STA} = \text{SD}_{u\text{-}p}$）聚合并比对当前日期，即可实时输出**工序级缺料预警看板**。

---

## 七、库存台账、预留与凭证过账规则

### 7.1 存放地点（`StorageLocation`）与五级仓库空间与货位（`WarehouseSpace`）

1. **`StorageLocation`（财务与库存台账核算主体）**：
   - `INTERNAL`（内部实体）：`WAREHOUSE`（仓库）、`SHOP_FLOOR`（工场）、`FACTORY_GATEHOUSE`（工厂大门）、`IQC_ROOM`（品检室）；
   - `EXTERNAL`（外部往来）：`VENDOR`（供应商）、`SUBCONTRACTOR`（外发厂）、`OUTSOURCING_CONTRACTOR`（外判厂）、`GROUP_COMPANY`（兄弟公司）、`OTHER_PARTICIPANT`（其他合作）；
   - `VIRTUAL`（损益与耗用对手端）：`WRITE_OFF`（报废注销）、`PHYSICAL_COUNT_DISCREPANCY`（盘点差异）、`PRODUCTION_BATCH`（生产批次）、`PRODUCT`（产品产出）、`RETURN`（退回）。
2. **`WarehouseSpace`（严格五级仓库空间与货位树）**：
   - 层级固定为四级：**`SUB_WAREHOUSE`（仓库，对应 $\text{SZ}_1 \dots \text{SZ}_n$，含 `physicalAddress`）→ `ROW`（行）→ `RACK`（架）→ `SHELF_LEVEL`（层）**，通过 `parentWarehouseSpaceId` 逐级关联。
   - **仓库收货区与仓库发货区属于功能作业区，不设立货架库位**，其临时停留实物归属对应 `WAREHOUSE` 存放地点下未分配货架库位（`warehouseSpaceId = null`）的结存过渡状态。

### 7.2 预留锁定与凭证过账规则

系统不设虚拟在途地点；跨存放地点移交期间物料归属仍属发送方，在接收方初收/核实瞬间自动生成不可修改的 `MaterialTransferJournal`（通过 `sourceActivityType` + 显式可空外键关联来源活动明细）：

| 触发活动与动作 | 库存预留变化 | 台账余额与记账凭证（`MaterialTransferJournal`） |
| :--- | :--- | :--- |
| **`ProductionMaterialRequisition` 提交** (`WAREHOUSE_STOCK`) | 写入 `InventoryReservation`，递增 `InventoryLedgerBalance.reservedQuantity` | **不产生**流水凭证，账面物理结存不变，仅锁定可用量 `Available Qty` |
| **`ProductionMaterialRequisition` 取消 / 关闭余量** | 置 `RELEASED`，扣减 `reservedQuantity` | 不产生流水凭证 |
| **`WarehousePickJobItem` 拣货出架** (`PICKED`) | 核销对应 `InventoryReservation`（`fulfilledQuantity` 增加）并释放相应预留占用 | 同仓库内部从货架 `actualWarehouseSpace` 扣减库位可用余额；存放地点总余额不变；生成内部移位凭证或待 `WarehouseDispatch` 出库扣减 |
| **`MaterialTransfer` 核实** (`VERIFIED`) | — | 同仓库内移位，存放地点总余额不变；增加 `targetWarehouseSpace` 结存（库内移位同步扣减 `sourceWarehouseSpace`） |
| **协同交接活动初收** (`RECEIVED`) | — | 发送方 `StorageLocation` 记 `OUTWARD receivedQuantity`；接收方 `StorageLocation` 记 `INWARD receivedQuantity`（`ShopFloorDispatch` / `OutboundDelivery` 等允许无编码中途件时 `materialItemId = null`） |
| **协同交接活动核实** (`VERIFIED`) | — | 若 `verifiedQuantity ≠ receivedQuantity`，按差额同步补记或冲减收发双方流水 |
| **差异处理 · 短收 `REPLENISH_BY_SENDER`** | — | 按核实数结清本活动，未收差额自然保留在发送方库存，由发送方另起新活动补发 |
| **差异处理 · 短收 `WRITE_OFF` / `ACCEPT_AS_VERIFIED`** | — | 在发送方生成 `InventoryAdjustment` 核销，对手端记入 `VIRTUAL.WRITE_OFF` |
| **差异处理 · 超收 `ACCEPT_AS_VERIFIED` / `RETURN_TO_SENDER`** | — | 前者发送方生成盘盈调整补足发出；后者先按实收入账再发起反向 `MaterialReturn` 退回 |
| **`MaterialReturn` (`OVER_DISPATCH_RETURN`)** | — | 随发料预建时不记账；待工场退回实物由收货区核实时过账（工场 `OUTWARD` → 仓库 `INWARD`），锯缝损耗自然留存工场耗用 |
| **`ExternalDelivery` 点大数与结单** | 若绑定 `boundRequisitionItemId` 可联动唤醒新购预留 | 点大数按申报数暂记大门；下游全部核实后由大门核实结单按实收差额自动调整 |

---

## 八、领域本体模型与 ER 关系

### 8.1 物料需求计划领域（`Mantis.Mrp`）ER

```mermaid
erDiagram
    BillOfMaterial ||--|{ BillOfMaterialItem : "billOfMaterialId"
    ProductionBatch ||--|{ ProductionBatchSkuItem : "productionBatchId"
    ProductionBatch ||--|{ ProductionBatchSchedule : "productionBatchId"
    WipInventory ||--|{ WipInventoryComponent : "wipInventoryId"
    CustomMadeFormulation ||--|{ CustomMadeFormulationItem : "formulationId"
    MaterialRequirement ||--|{ MaterialRequirementItem : "materialRequirementId"
    BillOfMaterial ||--o{ MaterialRequirement : "billOfMaterialId"
    BillOfMaterialItem ||--o{ MaterialRequirementItem : "sourceBillOfMaterialItemId"
    MaterialRequirementItem ||--o{ MaterialRequirementItem : "parentRequirementItemId"
    CustomMadeFormulation ||--o{ MaterialRequirementItem : "appliedFormulationId"

    ProductionMaterialRequisition ||--|{ ProductionMaterialRequisitionItem : "productionMaterialRequisitionId"
    MaterialRequirementItem ||--o{ ProductionMaterialRequisitionItem : "sourceMaterialRequirementItemId"
```

### 8.2 物流领域（`Mantis.Logistics`）ER

```mermaid
erDiagram
    ExternalDelivery ||--|{ ExternalDeliveryItem : "externalDeliveryId"
    ExternalDeliveryItem ||--o{ InboundDispatchItem : "sourceExternalDeliveryItemId"
    InboundDispatch ||--|{ InboundDispatchItem : "inboundDispatchId"
    InboundDispatchItem ||--o{ IqcInspection : "inboundDispatchItemId"
    InboundDispatchItem ||--o{ IqcDispatchItem : "sourceInboundDispatchItemId"
    IqcInspection ||--o{ IqcDispatchItem : "iqcInspectionId"
    IqcDispatch ||--|{ IqcDispatchItem : "iqcDispatchId"

    ProductionMaterialRequisitionItem ||--o{ ExternalDeliveryItem : "boundRequisitionItemId"

    ShopFloorDispatch ||--|{ ShopFloorDispatchItem : "shopFloorDispatchId"
    OutboundDelivery ||--|{ OutboundDeliveryItem : "outboundDeliveryId"
    ShopFloorDispatchItem ||--o{ OutboundDeliveryItem : "sourceShopFloorDispatchItemId"
    WarehouseDispatchItem ||--o{ OutboundDeliveryItem : "sourceWarehouseDispatchItemId"
    InboundDispatchItem ||--o{ OutboundDeliveryItem : "sourceInboundDispatchItemId"
    IqcDispatchItem ||--o{ OutboundDeliveryItem : "sourceIqcDispatchItemId"

    InternalDelivery ||--|{ InternalDeliveryHandover : "internalDeliveryId"
    InboundDispatch ||--o{ InternalDeliveryHandover : "inboundDispatchId"
    IqcDispatch ||--o{ InternalDeliveryHandover : "iqcDispatchId"
    MaterialReturn ||--o{ InternalDeliveryHandover : "materialReturnId"
    WarehouseDispatch ||--o{ InternalDeliveryHandover : "warehouseDispatchId"
    ShopFloorDispatch ||--o{ InternalDeliveryHandover : "shopFloorDispatchId"
    WarehousePickJob ||--o{ InternalDeliveryHandover : "warehousePickJobId"
```

### 8.3 仓储领域（`Mantis.Warehouse`）ER

```mermaid
erDiagram
    StorageLocation ||--o{ WarehouseSpace : "storageLocationId"
    WarehouseSpace ||--o{ WarehouseSpace : "parentWarehouseSpaceId (仓区→行→架→层)"
    WarehouseSpace ||--o{ MaterialItemWarehouseSpaceAssignment : "warehouseSpaceId"

    InventoryLedgerBalance ||--o{ InventoryReservation : "inventoryLedgerBalanceId"
    ProductionMaterialRequisitionItem ||--o{ InventoryReservation : "productionMaterialRequisitionItemId"

    MaterialTransfer ||--|{ MaterialTransferItem : "materialTransferId"
    InboundDispatchItem ||--o{ MaterialTransferItem : "sourceInboundDispatchItemId"
    IqcDispatchItem ||--o{ MaterialTransferItem : "sourceIqcDispatchItemId"
    MaterialReturnItem ||--o{ MaterialTransferItem : "sourceMaterialReturnItemId"
    MaterialTransferItem ||--o{ MaterialTransferItem : "sourceMaterialTransferItemId"

    MaterialReturn ||--|{ MaterialReturnItem : "materialReturnId"
    WarehouseDispatch ||--o{ MaterialReturn : "sourceWarehouseDispatchId"
    WarehouseDispatchItem ||--o{ MaterialReturnItem : "sourceWarehouseDispatchItemId"

    WarehousePickJob ||--|{ WarehousePickJobItem : "warehousePickJobId"
    ProductionMaterialRequisitionItem ||--o{ WarehousePickJobItem : "sourceProductionMaterialRequisitionItemId"
    InventoryReservation ||--o{ WarehousePickJobItem : "inventoryReservationId"

    WarehouseDispatch ||--|{ WarehouseDispatchItem : "warehouseDispatchId"
    WarehousePickJobItem ||--o{ WarehouseDispatchItem : "sourceWarehousePickJobItemId"
    ProductionMaterialRequisitionItem ||--o{ WarehouseDispatchItem : "productionMaterialRequisitionItemId"

    StorageLocation ||--o{ MaterialTransferJournal : "subjectLocationId"
    StorageLocation ||--o{ InventoryLedgerBalance : "storageLocationId"
    StorageLocation ||--o{ InventoryPeriodBalance : "storageLocationId"
    StorageLocation ||--o{ InventoryStockTakeBalance : "storageLocationId"
    StorageLocation ||--o{ InventoryAdjustment : "storageLocationId"
```

---

## 九、建模规范（对齐 `GDC-001` ~ `GDC-008`）

### 9.1 字段排布顺序

1. 业务自然标识与时间（活动号、行号、小票编号 `tagNumber`、执行时间）；
2. 业务性质与度量（供给来源、流转性质、批号、质量等级、计划/拣货/发货数量）；
3. **提交或发出段字段组**（`...RequisitionSubmissionFields` / `...HandoverDispatchFields`）；
4. 值对象快照引用（合作方、存放地点、`WarehouseSpaceReference`、`MaterialItemReference`、`ProductionBatchReference`、`WipStockReference`、`DemandOrigin`）；
5. **接收或核收段字段组**（`...RequisitionAcceptanceFields` / `...HandoverReceiptFields` / `...HandoverItemReceiptFields`）及接收方自有字段（如 `targetWarehouseSpace`）；
6. 生命周期字段组（`...LifecycleFields`）；
7. 外键沉底：先归属主表外键（如 `warehousePickJobId`、`warehouseDispatchId`），再上游来源外键（`source…ItemId`），最后关联业务外键（`materialRequisitionItemId`、`inventoryReservationId`）。

### 9.2 命名、外键与持久化刚性约束

| 规范条目 | 约束要求 | 本领域落地示例 |
| :--- | :--- | :--- |
| **`GDC-002` 无缩写命名** | 禁用 `Nr`、`Qty`、`Mat`、`SF`、`PB`、`PUR`、`Action`；布尔用 `is` 开头；时刻用 `At`/`Time`（`datetime`），自然日用 `Date`（`date`） | `batchNumber`、`plannedQuantity`、`scheduledArrivalDate`、`dispatchedAt`、`isInspectionRequired`、`ActivityOperation` |
| **`GDC-004` 消除多态关联** | 禁止 `documentType + documentId: uuid`；有限目标使用显式可空外键组，树形自关联注明实体名 | `parentWarehouseSpaceId`；`InternalDeliveryHandover`、`MaterialTransferJournal`、`InventoryAdjustment` 全显式可空外键 |
| **`GDC-006` 禁止存 URL** | 业务表不持久化任何 URL 或预签名链接 | `WarehousePickJobItem` 仅存 `tagNumber` |
| **`GDC-008` 交易快照保真** | 活动发出/提交后引用主数据展示属性必须固化快照，禁止历史查询实时 JOIN 漂移 | `StorageLocationReference`、`WarehouseSpaceReference`、`MaterialItemReference`、`ProductionBatchReference`、`WipStockReference` |

---

## 附录 A：物料流转性质 54 项字典（`MaterialTransferNature`）

|   ID   | 枚举代码 (Enum Code)                  | 中文名称 (CnName)     |    物流流向     | 典型业务场景与账务影响                                      |
| :----: | :------------------------------------ | :-------------------- | :-------------: | :---------------------------------------------------------- |
| **1**  | `PURCHASE_RECEIPT`                    | **采购收货**          |  入库 (INWARD)  | 外部供应商物料抵厂，大门收货点数并入库，增加库存资产        |
| **2**  | `PURCHASE_REPLACEMENT_RECEIPT`        | **换货收货**          |  入库 (INWARD)  | 供应商换货来料入库，核销前期换货发货记录                    |
| **3**  | `SUBCONTRACT_RECEIPT`                 | **外发加工收货**      |  入库 (INWARD)  | 外部加工厂加工完成品/半成品送抵入库，增加在制品或半成品资产 |
| **4**  | `OUTSOURCING_RECEIPT`                 | **外判加工收货**      |  入库 (INWARD)  | 外判厂商加工品送抵验收入库                                  |
| **5**  | `BORROW_RECEIPT`                      | **借入收货**          |  入库 (INWARD)  | 向外部合作方或关联企业临时借用物料入库，挂账应还借物        |
| **6**  | `INTER_COMPANY_TRANSFER_IN`           | **转公司转入**        |  入库 (INWARD)  | 集团内部跨法人公司实体物料调入，增加本法人实体资产          |
| **7**  | `PRODUCTION_ISSUE`                    | **生产发货**          | 出库 (OUTWARD)  | 仓库向工场生产批次发料，扣减仓库库存，转入工场在制库存      |
| **8**  | `STORAGE_ISSUE`                       | **发货存仓**          |  内部移位/出库  | 临时发料后寄存或备货暂存                                    |
| **9**  | `WORKSHOP_MATERIAL_ALLOCATION`        | **工场物料调配**      |    内部移位     | 工场之间的物料横向调拨，调整工场在制占用                    |
| **10** | `WORKSHOP_SURPLUS_RETURN`             | **工场退余料**        |  入库 (INWARD)  | 生产完工后工场将结余未耗用原料退回仓库，冲减工场在制占用    |
| **11** | `PURCHASE_REPLACEMENT_ISSUE`          | **换货发货**          | 出库 (OUTWARD)  | 将不合格或需调换的物料出厂发还供应商，扣减库存待换回        |
| **12** | `SUBCONTRACT_ISSUE`                   | **外发加工发货**      | 出库 (OUTWARD)  | 仓库向外发加工厂商发运原料/半成品，转为外部受托加工在制     |
| **13** | `OUTSOURCING_ISSUE`                   | **外判加工发货**      | 出库 (OUTWARD)  | 仓库向外判加工商发运加工物料                                |
| **14** | `LOAN_ISSUE`                          | **借出发货**          | 出库 (OUTWARD)  | 临时将物料出借给外部合作方或关联单位，挂账应收借物          |
| **15** | `INTER_COMPANY_TRANSFER_OUT`          | **转公司转出**        | 出库 (OUTWARD)  | 集团内部跨法人公司调出物料，转至关联方应收或内部往来        |
| **16** | `DAMAGED`                             | **损坏**              | 调整 (OUTWARD)  | 库内仓储或搬运过程中物料破损，扣减良品库存转废品或损耗      |
| **17** | `LOST`                                | **遗失**              | 调整 (OUTWARD)  | 物料丢失核销，扣减账面库存，计入营业外支出                  |
| **18** | `RECYCLING`                           | **循环再用**          |  入库 (INWARD)  | 废旧料、边角料或工装辅料经回收后重新入库利用                |
| **19** | `STOCK_TAKE_ADJUSTMENT`               | **盘点调整**          |  调整 (IN/OUT)  | 实物盘点与账面比对产生的盘盈入库或盘亏出库调整              |
| **20** | `WRITTEN_OFF`                         | **注销**              | 调整 (OUTWARD)  | 呆滞物料、报废物料资产账务清退核销                          |
| **21** | `PRODUCTION_PROCESS`                  | **生产过程**          |    内部消耗     | 生产工艺过程中的物料形态转化与加工转移                      |
| **22** | `PRODUCT_COST`                        | **产品成本**          |    账务归集     | 直接计入产品成本对象的物料结转                              |
| **23** | `DELIVERY_LOGISTICS`                  | **发货物流**          | 出库 (OUTWARD)  | 物流环节发运过程中的流转与配送交接                          |
| **24** | `WAREHOUSE_REINSPECTION`              | **仓库物料重检**      |  移位/状态变更  | 长期在库物料定期复检，良品转待检锁定                        |
| **25** | `REINSPECTED_STORAGE`                 | **重检物料存仓**      |  移位/状态变更  | 重检合格物料重新解锁入库存储                                |
| **26** | `INTER_WAREHOUSE_TRANSFER_OUT`        | **转仓(转出)**        | 移位 (OUTWARD)  | 物料从发货子仓调出，等待目标子仓核收                        |
| **27** | `INTER_WAREHOUSE_TRANSFER_IN`         | **转仓(转入)**        |  入库 (INWARD)  | 目标子仓收到跨仓调拨物料并上架入库                          |
| **28** | `PURCHASE_RETURN_ISSUE`               | **退货发货**          | 出库 (OUTWARD)  | 采购退货，将物料退回供应商并冲减应付账款                    |
| **29** | `RECOVER_LOANED_MATERIAL`             | **收回借出物料**      |  入库 (INWARD)  | 外部借方归还之前借出的物料，验收入库核销应收借物            |
| **30** | `RETURN_BORROWED_MATERIAL`            | **归还借入物料**      | 出库 (OUTWARD)  | 将向外部借用的物料归还出厂，核销应还借物挂账                |
| **31** | `WORKSHOP_RETURN`                     | **工场退料**          |  入库 (INWARD)  | 工场将不良品、错料或退单料退回仓库收货区                    |
| **32** | `WRONG_MATERIAL_EXCHANGE`             | **发错料换料**        |    内部调整     | 仓库发错料后工场退回并补换正确物料                          |
| **33** | `TOOLING_MATERIAL_USAGE`              | **制作工具用料**      | 出库 (OUTWARD)  | 工模治具工场领用生产材料自制工装治具                        |
| **34** | `TOOLING_SURPLUS_RETURN`              | **制作工具退余料**    |  入库 (INWARD)  | 工具治具制作完成后退回多余料                                |
| **35** | `RD_MATERIAL_USAGE`                   | **研发使用物料**      | 出库 (OUTWARD)  | 技术研发中心领用试制与打样物料，计入研发费用                |
| **36** | `RD_SURPLUS_RETURN`                   | **研发使用退余料**    |  入库 (INWARD)  | 研发试制完毕退回结余物料                                    |
| **37** | `TESTING_MATERIAL_USAGE`              | **测试使用物料**      | 出库 (OUTWARD)  | 实验室或测试部门领用破坏性检测与性能验证用料                |
| **38** | `TESTING_SURPLUS_RETURN`              | **测试使用退余料**    |  入库 (INWARD)  | 测试检测完成后退回剩余可用物料                              |
| **39** | `DEPARTMENT_INTERNAL_USE`             | **部门自用物料**      | 出库 (OUTWARD)  | 行政、后勤或厂务部门领用日常消耗品或物料，计入管理费用      |
| **40** | `TRANSPORT_PACKAGING_USAGE`           | **运输包装用料**      | 出库 (OUTWARD)  | 物流或包装组领用纸箱、托盘、捆扎带等包装物料                |
| **41** | `MATERIAL_SALE`                       | **出售物料**          | 出库 (OUTWARD)  | 边角余料、呆滞料或闲置原材料对外变卖出库                    |
| **42** | `MARKETING_COST`                      | **营销成本**          | 出库 (OUTWARD)  | 营销或展会部门领用物料/样板用于市场推广，计入销售费用       |
| **43** | `INTERNAL_MATERIAL_TRANSFER`          | **内部物料转移**      |    内部移位     | 工厂内部非生产性跨部门物资移交                              |
| **44** | `WORKSHOP_RETURN_RECEIPT`             | **工场回料收货**      |  入库 (INWARD)  | 仓库确认接收工场回流的加工回料或委外返回料                  |
| **45** | `SAMPLE_MATERIAL_USAGE`               | **物料样办用料**      | 出库 (OUTWARD)  | 制作打样样板物料领用                                        |
| **46** | `SAMPLE_SURPLUS_RETURN`               | **物料样办退料**      |  入库 (INWARD)  | 样板制作完毕退回余料                                        |
| **47** | `RELOCATION_TRANSFER_IN`              | **搬厂转入**          |  入库 (INWARD)  | 工厂搬迁或厂房转移时，物资转入新厂区仓库                    |
| **48** | `RELOCATION_TRANSFER_OUT`             | **搬厂转出**          | 出库 (OUTWARD)  | 工厂搬迁时，物资从老厂区清点出厂                            |
| **49** | `SELF_MANUFACTURED_COMPONENT_ISSUE`   | **自造配件发货**      | 出库 (OUTWARD)  | 配件工场完工的自造配件发往装配工场或外发加工                |
| **50** | `SELF_MANUFACTURED_COMPONENT_STORAGE` | **自造配件存仓**      |  入库 (INWARD)  | 配件工场生产完成的自造配件检验合格后入库存储                |
| **51** | `SUBCONTRACT_SURPLUS_RETURN`          | **外发加工完退余料**  |  入库 (INWARD)  | 外发加工商加工完成后退回剩余原材料                          |
| **52** | `CUSTOMER_SUPPLIED_MATERIAL`          | **客来料**            |  入库 (INWARD)  | 品牌客户指定或提供的客供客来料入库，属于受托代管物料        |
| **53** | `PRODUCTION_COMPLETION`               | **生产完成**          |  入库 (INWARD)  | 生产线成品完工验收合格后入库存储，结转产成品资产            |
| **54** | `INTER_COMPANY_PRODUCTION`            | **转公司生产**        | 出库/跨法人调拨 | 集团内委托跨法人兄弟工厂代工生产时物料调配出库              |
