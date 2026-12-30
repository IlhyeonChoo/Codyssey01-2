// Production needs an explicit worker mode before it can enqueue analysis.
const mode = import.meta.env.VITE_SKILLPATH_MODE || (import.meta.env.PROD ? 'browser' : 'sample')
export const analysisMode = mode === 'live' ? 'live' : 'sample'
export const workerEnabled = mode === 'sample' || mode === 'live'
export const tabProfile = !workerEnabled && mode !== 'tags'
