import { useCallback, useEffect, useState } from 'react'
import { ApiError, EventItem, fetchEvents } from './api'

function formatEventDate(iso: string): { date: string; time: string } {
  const parsed = new Date(iso)
  return {
    date: parsed.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    }),
    time: parsed.toLocaleTimeString('en-US', {
      hour: '2-digit',
      minute: '2-digit',
    }),
  }
}

function formatMoney(raw: string): string {
  const numeric = Number(raw)
  return Number.isFinite(numeric) ? `$${numeric.toFixed(2)}` : `$${raw}`
}

export function EventsPage() {
  const [events, setEvents] = useState<EventItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const loadEvents = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const items = await fetchEvents()
      setEvents(items)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load upcoming events.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadEvents()
  }, [loadEvents])

  return (
    <section aria-label="Upcoming Events" className="space-y-6">
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[#181615] pb-3">
        <h1 className="font-display text-3xl font-bold uppercase tracking-tight">
          Upcoming Schedule
        </h1>
        <span className="font-mono text-xs uppercase text-[#5c554e]">
          {loading ? 'Loading...' : `${events.length} listed`}
        </span>
      </div>

      {loading && (
        <p className="border border-[#181615] bg-[#fdfbf7] px-4 py-6 font-mono text-xs uppercase text-[#5c554e]">
          Loading upcoming events...
        </p>
      )}

      {!loading && error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 border border-[#e4572e] bg-[#fdf1ed] px-4 py-3 font-mono text-xs text-[#a63414]"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={() => void loadEvents()}
            className="cursor-pointer border border-[#a63414] px-2.5 py-1 uppercase hover:bg-[#e4572e] hover:text-[#fdfbf7]"
          >
            Retry
          </button>
        </div>
      )}

      {!loading && !error && events.length === 0 && (
        <p className="border border-dashed border-[#181615] bg-[#fdfbf7] px-4 py-8 text-center font-mono text-xs uppercase text-[#5c554e]">
          No upcoming events scheduled right now.
        </p>
      )}

      {!loading && !error && events.length > 0 && (
        <div className="space-y-4">
          {events.map((event) => {
            const { date, time } = formatEventDate(event.starts_at)
            const soldOut = event.seats_available <= 0

            return (
              <article
                key={event.id}
                className="grid grid-cols-1 border border-[#181615] bg-[#fdfbf7] md:grid-cols-[1fr_220px]"
              >
                <div className="flex flex-col justify-between gap-4 p-5">
                  <div>
                    <div className="flex flex-wrap items-center gap-2 font-mono text-xs uppercase">
                      <span className="border border-[#181615] px-1.5 py-0.5 font-semibold">
                        {event.event_code}
                      </span>
                      <span className="text-[#5c554e]">{event.category}</span>
                    </div>
                    <h2 className="mt-2 font-display text-2xl font-bold uppercase tracking-tight">
                      {event.name}
                    </h2>
                    <p className="mt-1 text-sm text-[#5c554e]">{event.venue}</p>
                  </div>

                  <p
                    className={`font-mono text-xs uppercase ${
                      soldOut ? 'font-semibold text-[#e4572e]' : 'text-[#181615]'
                    }`}
                  >
                    {soldOut ? 'Sold out' : `${event.seats_available} seats left`}
                  </p>
                </div>

                <div className="flex flex-row items-center justify-between border-t border-dashed border-[#181615] bg-[#f9f6ef] p-5 md:flex-col md:items-start md:border-t-0 md:border-l">
                  <div>
                    <p className="font-mono text-[11px] uppercase tracking-wider text-[#5c554e]">
                      Date &amp; Time
                    </p>
                    <p className="mt-1 font-mono text-sm font-medium">{date}</p>
                    <p className="font-mono text-xs text-[#5c554e]">{time}</p>
                  </div>

                  <div className="text-right md:mt-4 md:text-left">
                    <p className="font-mono text-[11px] uppercase tracking-wider text-[#5c554e]">
                      Admission
                    </p>
                    <p className="mt-0.5 font-mono text-xl font-semibold text-[#181615]">
                      {formatMoney(event.ticket_price)}
                    </p>
                  </div>
                </div>
              </article>
            )
          })}
        </div>
      )}
    </section>
  )
}
