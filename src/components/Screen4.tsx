import { useState, useEffect, useRef, useCallback } from 'react'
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

function Screen4() {
  const [embedUrl, setEmbedUrl] = useState<string | null>(null)
  const [currentStreamIndex, setCurrentStreamIndex] = useState<number>(0)
  const [availableStreams, setAvailableStreams] = useState<Webcast[]>([])
  const [statusMessage, setStatusMessage] = useState<string>('Loading streams...')
  const [isLoading, setIsLoading] = useState(true)
  const iframeRef = useRef<HTMLIFrameElement>(null)
  const checkIntervalRef = useRef<NodeJS.Timeout | null>(null)

  // Fetch live streams from The Blue Alliance API
  const fetchLiveStreams = async () => {
    try {
      setIsLoading(true)
      
      // Get current year
      const currentYear = new Date().getFullYear()
      
      // Fetch events for current year
      // TBA API key is optional but recommended (get from https://www.thebluealliance.com/account)
      const apiKey = import.meta.env.VITE_TBA_API_KEY || ''
      
      const headers: HeadersInit = {
        'X-TBA-Auth-Key': apiKey
      }
      
      // Remove empty auth key header if not set
      if (!apiKey) {
        delete headers['X-TBA-Auth-Key']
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

  const checkStreamStatus = () => {
    // Check if current stream is still valid
    // This is a simple check - in production you might want to ping the stream URL
    if (availableStreams.length > 0 && currentStreamIndex < availableStreams.length) {
      const currentStream = availableStreams[currentStreamIndex]
      const embed = convertWebcastToEmbedUrl(currentStream)
      if (embed) {
        setEmbedUrl(embed)
        setStatusMessage('')
      }
    }
  }

  const moveToNextStream = useCallback(() => {
    setCurrentStreamIndex(prev => {
      if (availableStreams.length > 0) {
        const nextIndex = (prev + 1) % availableStreams.length
        const nextStream = availableStreams[nextIndex]
        const embed = convertWebcastToEmbedUrl(nextStream)
        if (embed) {
          setEmbedUrl(embed)
          setStatusMessage('')
        }
        return nextIndex
      }
      return prev
    })
  }, [availableStreams, convertWebcastToEmbedUrl])

  useEffect(() => {
    const loadStreams = async () => {
      const streams = await fetchLiveStreams()
      setAvailableStreams(streams)
      setIsLoading(false)

      if (streams.length === 0) {
        setStatusMessage('No live streams available')
        setEmbedUrl(null)
      } else {
        setStatusMessage(`Found ${streams.length} live stream(s)`)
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

    // Check stream status every 30 seconds
    checkIntervalRef.current = setInterval(checkStreamStatus, 30 * 1000)

    return () => {
      clearInterval(refreshInterval)
      if (checkIntervalRef.current) {
        clearInterval(checkIntervalRef.current)
      }
    }
  }, [])

  useEffect(() => {
    // When stream index changes, update the embed URL
    if (availableStreams.length > 0 && currentStreamIndex < availableStreams.length) {
      const stream = availableStreams[currentStreamIndex]
      const embed = convertWebcastToEmbedUrl(stream)
      if (embed) {
        setEmbedUrl(embed)
      }
    }
  }, [currentStreamIndex, availableStreams])

  // Listen for iframe errors or stream end (basic implementation)
  useEffect(() => {
    if (iframeRef.current && embedUrl) {
      // Try to detect when stream ends by checking iframe load
      const iframe = iframeRef.current
      const handleLoad = () => {
        // Stream loaded successfully
        setStatusMessage('')
      }

      const handleError = () => {
        // Stream error - move to next
        console.log('Stream error, moving to next')
        setTimeout(() => {
          moveToNextStream()
        }, 5000) // Wait 5 seconds before switching
      }

      iframe.addEventListener('load', handleLoad)
      // Note: iframe error events are limited by browser security
      // We'll rely on periodic checks instead

      return () => {
        iframe.removeEventListener('load', handleLoad)
      }
    }
  }, [embedUrl])

  // Auto-advance to next stream every 2 hours (streams typically last this long)
  useEffect(() => {
    if (availableStreams.length > 1) {
      const advanceInterval = setInterval(() => {
        moveToNextStream()
      }, 2 * 60 * 60 * 1000) // 2 hours

      return () => clearInterval(advanceInterval)
    }
  }, [availableStreams.length, moveToNextStream])

  return (
    <div className="screen screen4">
      {isLoading ? (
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
          {availableStreams.length > 1 && (
            <div className="stream-info">
              Stream {currentStreamIndex + 1} of {availableStreams.length}
            </div>
          )}
        </>
      ) : (
        <div className="no-stream">
          <div className="no-stream-content">
            <div className="stream-icon">📺</div>
            <p>{statusMessage || 'No live streams available'}</p>
            <p className="stream-hint">Checking The Blue Alliance for active streams...</p>
          </div>
        </div>
      )}
    </div>
  )
}

export default Screen4
