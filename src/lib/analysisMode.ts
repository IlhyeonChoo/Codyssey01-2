// Production needs an explicit worker mode before it can enqueue analysis.
const configured: string = import.meta.env.VITE_SKILLPATH_MODE?.trim() || (import.meta.env.PROD ? 'tags' : 'sample')
// Keep sample as the base mode for deployments that predate account-level GPU access.
const mode = configured === 'sample' && import.meta.env.VITE_SKILLPATH_OWNER_GPU === '1' ? 'local' : configured
export const workerEnabled = mode === 'sample' || mode === 'local' || mode === 'live'
export const analysisMode = workerEnabled ? mode : 'sample'
export type AnalysisMode = typeof analysisMode
