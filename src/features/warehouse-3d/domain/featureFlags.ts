/**
 * Centralised feature flags for the 3D warehouse console.
 * Pickers (people), vehicles, AGVs and the live auto-simulation are fully implemented in `scene/agents.ts`
 * but stay switched off by default. Flip a flag here to bring them back.
 */
export const WAREHOUSE_3D_FEATURE_FLAGS = {
  enablePickers: false,
  enableVehicles: false,
  enableAgv: false,
  enableLiveSimulation: false,
} as const;

export type Warehouse3DFeatureFlags = typeof WAREHOUSE_3D_FEATURE_FLAGS;
