// Served by the tray on its own access point. The client never handles Wi-Fi credentials.
// Read the gateway from the device at setup time.

// The board may receive a different address on its next network join.
export const defaultBoardPage = ''
export function boardPage(raw:string) {
  try {
    const url=new URL(raw.trim())
    if(!['http:','https:'].includes(url.protocol)||url.username||url.password||url.search||url.hash)return null
    return url.href
  } catch { return null }
}
