// Live streams from The Blue Alliance, shared by the stream screen and the mentor panel.
export interface Webcast {
  type: string
  channel: string
  date?: string
  file?: string
}

interface TbaEvent {
  key: string
  name: string
  webcasts: Webcast[]
  start_date: string
  end_date: string
}

function liveWebcasts(events: TbaEvent[]): Webcast[] {
  const now = new Date()
  const streams: Webcast[] = []
  for (const event of events) {
    const start = new Date(event.start_date)
    const end = new Date(event.end_date)
    end.setDate(end.getDate() + 1) // day buffer
    if (now < start || now > end) continue
    for (const w of event.webcasts ?? []) {
      if (w.type === 'youtube' || w.type === 'twitch') streams.push(w)
    }
  }
  return streams
}

export async function fetchLiveStreams(): Promise<Webcast[]> {
  try {
    const headers: HeadersInit = {}
    const apiKey = import.meta.env.VITE_TBA_API_KEY || ''
    if (apiKey) headers['X-TBA-Auth-Key'] = apiKey
    const res = await fetch(
      `https://www.thebluealliance.com/api/v3/events/${new Date().getFullYear()}`,
      { headers },
    )
    if (!res.ok) throw new Error(`TBA API error: ${res.status}`)
    return liveWebcasts(await res.json())
  } catch (error) {
    console.error('Error fetching streams:', error)
    return []
  }
}

// A normal watch link for a webcast (what a mentor would paste), or null if we can't make one.
export function webcastToLink(w: Webcast): string | null {
  if (w.type === 'twitch' && w.channel) return `https://twitch.tv/${w.channel.replace(/^.*twitch\.tv\//, '')}`
  if (w.type === 'youtube' && w.channel) {
    if (/^[\w-]{11}$/.test(w.channel)) return `https://www.youtube.com/watch?v=${w.channel}`
    if (/youtube\.com|youtu\.be/.test(w.channel)) return w.channel
  }
  return null
}

export const webcastLabel = (w: Webcast) =>
  `${w.type === 'twitch' ? 'Twitch' : 'YouTube'} · ${w.channel}`
