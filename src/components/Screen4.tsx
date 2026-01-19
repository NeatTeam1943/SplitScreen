import { useState, useEffect, useRef, useCallback } from 'react'
import { doc, onSnapshot } from 'firebase/firestore'
import { db } from '../firebase/config'
import './Screen4.css'

interface Webcast {
  type: string
  channel: string
  date?: string
  file?: string
}

interface Event {
  key: string
  name: string
  webcasts: Webcast[]
  start_date: string
  end_date: string
}

interface StreamData {
  link: string
}

function Screen4() {
  const [embedUrl, setEmbedUrl] = useState<string | null>(null)
  const [currentStreamIndex, setCurrentStreamIndex] = useState<number>(0)
  const [availableStreams, setAvailableStreams] = useState<Webcast[]>([])
  const [statusMessage, setStatusMessage] = useState<string>('Loading streams...')
  const [isLoading, setIsLoading] = useState(true)
  const [useFirebaseStream, setUseFirebaseStream] = useState<boolean>(false)
  const iframeRef = useRef<HTMLIFrameElement>(null)

  // Convert regular URL to embed format (for Firebase links)
  const convertToEmbedUrl = useCallback((url: string): string | null => {
    // YouTube URL patterns
    const youtubeRegex = /(?:youtube\.com\/(?:[^\/]+\/.+\/|(?:v|e(?:mbed)?)\/|.*[?&]v=)|youtu\.be\/)([^"&?\/\s]{11})/
    const youtubeMatch = url.match(youtubeRegex)
    if (youtubeMatch) {
      return `https://www.youtube.com/embed/${youtubeMatch[1]}?autoplay=1&mute=0`
    }

    // Twitch URL patterns
    const twitchChannelRegex = /twitch\.tv\/([a-zA-Z0-9_]+)/
    const twitchMatch = url.match(twitchChannelRegex)
    if (twitchMatch) {
      return `https://player.twitch.tv/?channel=${twitchMatch[1]}&parent=${window.location.hostname}&muted=false`
    }

    // Twitch VOD pattern
    const twitchVodRegex = /twitch\.tv\/videos\/(\d+)/
    const twitchVodMatch = url.match(twitchVodRegex)
    if (twitchVodMatch) {
      return `https://player.twitch.tv/?video=${twitchVodMatch[1]}&parent=${window.location.hostname}&muted=false`
    }

    return null
  }, [])

  // Listen to Firebase for stream link (priority override)
  useEffect(() => {
    const streamRef = doc(db, 'stream', 'link')
    const unsubscribe = onSnapshot(streamRef, (docSnapshot) => {
      if (docSnapshot.exists()) {
        const data = docSnapshot.data() as StreamData
        const link = data.link?.trim()
        
        if (link && link.length > 0) {
          // Firebase link takes priority - use it
          setUseFirebaseStream(true)
          const embed = convertToEmbedUrl(link)
          if (embed) {
            setEmbedUrl(embed)
            setStatusMessage('Using Firebase stream')
            setIsLoading(false)
          } else {
            setStatusMessage('Invalid stream URL in Firebase')
            setEmbedUrl(null)
          }
        } else {
          // No Firebase link - fall back to TBA
          setUseFirebaseStream(false)
        }
      } else {
        // No Firebase document - fall back to TBA
        setUseFirebaseStream(false)
      }
    }, (error) => {
      console.error('Error loading Firebase stream:', error)
      setUseFirebaseStream(false)
    })

    return () => unsubscribe()
  }, [convertToEmbedUrl])

  // Fetch live streams from The Blue Alliance API (only if not using Firebase)
  const fetchLiveStreams = async () => {
    try {
      // Get current year
      const currentYear = new Date().getFullYear()
      
      // Fetch events for current year
      // TBA API key is optional but recommended (get from https://www.thebluealliance.com/account)
      const apiKey = import.meta.env.VITE_TBA_API_KEY || ''
      
      const headers: HeadersInit = {}
      if (apiKey) {
        headers['X-TBA-Auth-Key'] = apiKey
      }

      const response = await fetch(
        `https://www.thebluealliance.com/api/v3/events/${currentYear}`,
        { headers }
      )

      if (!response.ok) {
        throw new Error(`TBA API error: ${response.status}`)
      }

      const events: Event[] = await response.json()
      return processEventsForLiveStreams(events)
    } catch (error) {
      console.error('Error fetching streams:', error)
      return []
    }
  }

  const processEventsForLiveStreams = (events: Event[]): Webcast[] => {
    const now = new Date()
    const streams: Webcast[] = []

    // Filter events that are currently happening (within date range)
    const activeEvents = events.filter(event => {
      const startDate = new Date(event.start_date)
      const endDate = new Date(event.end_date)
      // Add a day buffer to catch events that just ended or are starting
      endDate.setDate(endDate.getDate() + 1)
      return now >= startDate && now <= endDate
    })

    // Collect all webcasts from active events
    activeEvents.forEach(event => {
      if (event.webcasts && event.webcasts.length > 0) {
        event.webcasts.forEach(webcast => {
          // Prioritize YouTube and Twitch streams
          if (webcast.type === 'youtube' || webcast.type === 'twitch') {
            streams.push(webcast)
          }
        })
      }
    })

    return streams
  }

  const convertWebcastToEmbedUrl = useCallback((webcast: Webcast): string | null => {
    if (webcast.type === 'youtube') {
      if (webcast.channel) {
        // TBA provides channel in format like "UC..." or full YouTube URL
        // Extract video ID or channel ID
        let channelId = webcast.channel
        
        // If it's a full URL, extract the ID
        if (webcast.channel.includes('youtube.com') || webcast.channel.includes('youtu.be')) {
          const videoMatch = webcast.channel.match(/(?:youtube\.com\/(?:[^\/]+\/.+\/|(?:v|e(?:mbed)?)\/|.*[?&]v=)|youtu\.be\/)([^"&?\/\s]{11})/)
          if (videoMatch) {
            return `https://www.youtube.com/embed/${videoMatch[1]}?autoplay=1&mute=0`
          }
          const channelMatch = webcast.channel.match(/(?:channel\/|user\/|@)([a-zA-Z0-9_-]+)/)
          if (channelMatch) {
            channelId = channelMatch[1]
          }
        }
        
        // For YouTube, try to get live stream from channel
        // Note: Direct channel embedding may not work, so we try video ID format
        if (channelId.length === 11) {
          // Looks like a video ID
          return `https://www.youtube.com/embed/${channelId}?autoplay=1&mute=0`
        } else {
          // Channel ID - try to embed as live stream
          return `https://www.youtube.com/embed/live_stream?channel=${channelId}&autoplay=1&mute=0`
        }
      }
    } else if (webcast.type === 'twitch') {
      if (webcast.channel) {
        // Extract channel name from URL if needed
        let channelName = webcast.channel
        if (webcast.channel.includes('twitch.tv/')) {
          const match = webcast.channel.match(/twitch\.tv\/([a-zA-Z0-9_]+)/)
          if (match) {
            channelName = match[1]
          }
        }
        return `https://player.twitch.tv/?channel=${channelName}&parent=${window.location.hostname}&muted=false`
      }
    }

    return null
  }, [])

  const moveToNextStream = useCallback(() => {
    if (!useFirebaseStream && availableStreams.length > 0) {
      setCurrentStreamIndex(prev => {
        const nextIndex = (prev + 1) % availableStreams.length
        const nextStream = availableStreams[nextIndex]
        const embed = convertWebcastToEmbedUrl(nextStream)
        if (embed) {
          setEmbedUrl(embed)
          setStatusMessage('')
        }
        return nextIndex
      })
    }
  }, [availableStreams, convertWebcastToEmbedUrl, useFirebaseStream])

  // Load TBA streams only if not using Firebase stream
  useEffect(() => {
    if (useFirebaseStream) {
      // Using Firebase stream, don't load TBA
      return
    }

    const loadStreams = async () => {
      setIsLoading(true)
      const streams = await fetchLiveStreams()
      setAvailableStreams(streams)
      setIsLoading(false)

      if (streams.length === 0) {
        setStatusMessage('No live streams available')
        setEmbedUrl(null)
      } else {
        setStatusMessage(`Found ${streams.length} live stream(s) from The Blue Alliance`)
        // Start with first stream
        const firstEmbed = convertWebcastToEmbedUrl(streams[0])
        if (firstEmbed) {
          setEmbedUrl(firstEmbed)
          setCurrentStreamIndex(0)
        }
      }
    }

    loadStreams()

    // Refresh streams every 5 minutes
    const refreshInterval = setInterval(loadStreams, 5 * 60 * 1000)

    return () => {
      clearInterval(refreshInterval)
    }
  }, [useFirebaseStream, convertWebcastToEmbedUrl])

  // Auto-advance to next stream every 2 hours (only for TBA streams)
  useEffect(() => {
    if (!useFirebaseStream && availableStreams.length > 1) {
      const advanceInterval = setInterval(() => {
        moveToNextStream()
      }, 2 * 60 * 60 * 1000) // 2 hours

      return () => clearInterval(advanceInterval)
    }
  }, [availableStreams.length, moveToNextStream, useFirebaseStream])

  return (
    <div className="screen screen4">
      {isLoading && !useFirebaseStream ? (
        <div className="no-stream">
          <div className="no-stream-content">
            <div className="stream-icon">⏳</div>
            <p>{statusMessage}</p>
          </div>
        </div>
      ) : embedUrl ? (
        <>
          <iframe
            ref={iframeRef}
            src={embedUrl}
            className="stream-iframe"
            allow="autoplay; fullscreen"
            allowFullScreen
            frameBorder="0"
          />
          {!useFirebaseStream && availableStreams.length > 1 && (
            <div className="stream-info">
              Stream {currentStreamIndex + 1} of {availableStreams.length}
            </div>
          )}
          {useFirebaseStream && (
            <div className="stream-info">
              Firebase Stream
            </div>
          )}
        </>
      ) : (
        <div className="no-stream">
          <div className="no-stream-content">
            <div className="stream-icon">📺</div>
            <p>{statusMessage || 'No live streams available'}</p>
            <p className="stream-hint">
              {useFirebaseStream 
                ? 'Add a valid YouTube or Twitch link in Firebase' 
                : 'Checking The Blue Alliance for active streams...'}
            </p>
          </div>
        </div>
      )}
    </div>
  )
}

export default Screen4
