export const linkedPhone = location.hostname === 'appassets.androidplatform.net'
export function kit(id: string) {
  return id === 'handle' ? '19507D' : id === 'plane' ? 'plane' : null
}
export function launchLive(id: string) {
  const model = kit(id)
  if (!linkedPhone || !model) return false
  location.assign('matter://assemble/' + model)
  return true
}
