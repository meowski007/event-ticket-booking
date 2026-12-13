import { FormEvent, useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  ApiError,
  BookingItem,
  createBooking,
  EventFilters,
  EventItem,
  fetchEvents,
  User,
} from './api'

const EMPTY_FILTERS: EventFilters = {
  q: '',
  category: '',
  startsFrom: '',
  startsTo: '',
  minPrice: '',
  maxPrice: '',
}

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

interface EventsPageProps {
  user: User | null
}

export function EventsPage({ user }: EventsPageProps) {
  const navigate = useNavigate()
  const [events, setEvents] = useState<EventItem[]>([])
  const [filters, setFilters] = useState<EventFilters>(EMPTY_FILTERS)
  const [appliedFilters, setAppliedFilters] = useState<EventFilters>(EMPTY_FILTERS)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [quantities, setQuantities] = useState<Record<number, number>>({})
  const [bookingEventId, setBookingEventId] = useState<number | null>(null)
  const [bookingFeedback, setBookingFeedback] = useState<
    Record<number, { ok: boolean; text: string }>
  >({})

  const loadEvents = useCallback(async (activeFilters: EventFilters) => {
    setLoading(true)
    setError(null)
    try {
      const items = await fetchEvents(activeFilters)
      setEvents(items)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load upcoming events.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadEvents(appliedFilters)
  }, [appliedFilters, loadEvents])

  function handleFilterSubmit(event: FormEvent) {
    event.preventDefault()
    setAppliedFilters({ ...filters })
  }

  function handleClear() {
    setFilters(EMPTY_FILTERS)
    setAppliedFilters(EMPTY_FILTERS)
  }

  function getQuantity(eventItem: EventItem): number {
    const current = quantities[eventItem.id] ?? 1
    return Math.min(Math.max(1, current), Math.max(1, eventItem.seats_available))
  }

  function stepQuantity(eventItem: EventItem, delta: number) {
    const next = Math.min(
      Math.max(1, getQuantity(eventItem) + delta),
      Math.max(1, eventItem.seats_available),
    )
    setQuantities((prev) => ({ ...prev, [eventItem.id]: next }))
  }

  async function handleBook(eventItem: EventItem) {
    if (!user) {
      navigate('/login')
      return
    }
    const tickets = getQuantity(eventItem)
    setBookingEventId(eventItem.id)
    setBookingFeedback((prev) => {
      const copy = { ...prev }
      delete copy[eventItem.id]
      return copy
    })

    try {
      const booking: BookingItem = await createBooking(eventItem.id, tickets)
      setEvents((prev) =>
        prev.map((item) =>
          item.id === eventItem.id
            ? { ...item, seats_available: Math.max(0, item.seats_available - tickets) }
            : item,
        ),
      )
      setQuantities((prev) => ({ ...prev, [eventItem.id]: 1 }))
      const label = tickets === 1 ? 'ticket' : 'tickets'
      setBookingFeedback((prev) => ({
        ...prev,
        [eventItem.id]: {
          ok: true,
          text: `Booked ${booking.tickets} ${label} — ${formatMoney(booking.total_price)}`,
        },
      }))
    } catch (err) {
      setBookingFeedback((prev) => ({
        ...prev,
        [eventItem.id]: {
          ok: false,
          text: err instanceof ApiError ? err.message : 'Booking failed.',
        },
      }))
    } finally {
      setBookingEventId(null)
    }
  }

  const hasActiveFilters = Object.values(appliedFilters).some((value) => Boolean(value?.trim()))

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

      <form
        onSubmit={handleFilterSubmit}
        className="grid grid-cols-1 gap-3 border border-[#181615] bg-[#fdfbf7] p-4 sm:grid-cols-2 lg:grid-cols-6"
      >
        <div className="sm:col-span-2">
          <label htmlFor="filter-q" className="block font-mono text-[11px] uppercase text-[#5c554e]">
            Search
          </label>
          <input
            id="filter-q"
            type="text"
            placeholder="Name, venue, or code"
            value={filters.q ?? ''}
            onChange={(e) => setFilters((prev) => ({ ...prev, q: e.target.value }))}
            className="mt-1 w-full border border-[#181615] bg-[#f6f2ea] px-2.5 py-1.5 text-sm focus:border-[#e4572e] focus:outline-none"
          />
        </div>

        <div>
          <label
            htmlFor="filter-category"
            className="block font-mono text-[11px] uppercase text-[#5c554e]"
          >
            Category
          </label>
          <select
            id="filter-category"
            value={filters.category ?? ''}
            onChange={(e) => setFilters((prev) => ({ ...prev, category: e.target.value }))}
            className="mt-1 w-full border border-[#181615] bg-[#f6f2ea] px-2.5 py-1.5 text-sm focus:border-[#e4572e] focus:outline-none"
          >
            <option value="">All</option>
            <option value="concert">Concert</option>
            <option value="conference">Conference</option>
            <option value="sports">Sports</option>
            <option value="theatre">Theatre</option>
          </select>
        </div>

        <div>
          <label
            htmlFor="filter-from"
            className="block font-mono text-[11px] uppercase text-[#5c554e]"
          >
            From Date
          </label>
          <input
            id="filter-from"
            type="date"
            value={filters.startsFrom ?? ''}
            onChange={(e) => setFilters((prev) => ({ ...prev, startsFrom: e.target.value }))}
            className="mt-1 w-full border border-[#181615] bg-[#f6f2ea] px-2.5 py-1.5 font-mono text-xs focus:border-[#e4572e] focus:outline-none"
          />
        </div>

        <div>
          <label
            htmlFor="filter-to"
            className="block font-mono text-[11px] uppercase text-[#5c554e]"
          >
            To Date
          </label>
          <input
            id="filter-to"
            type="date"
            value={filters.startsTo ?? ''}
            onChange={(e) => setFilters((prev) => ({ ...prev, startsTo: e.target.value }))}
            className="mt-1 w-full border border-[#181615] bg-[#f6f2ea] px-2.5 py-1.5 font-mono text-xs focus:border-[#e4572e] focus:outline-none"
          />
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label
              htmlFor="filter-min-price"
              className="block font-mono text-[11px] uppercase text-[#5c554e]"
            >
              Min Price
            </label>
            <input
              id="filter-min-price"
              type="number"
              min="0"
              step="0.01"
              value={filters.minPrice ?? ''}
              onChange={(e) => setFilters((prev) => ({ ...prev, minPrice: e.target.value }))}
              className="mt-1 w-full border border-[#181615] bg-[#f6f2ea] px-2 py-1.5 font-mono text-xs focus:border-[#e4572e] focus:outline-none"
            />
          </div>
          <div>
            <label
              htmlFor="filter-max-price"
              className="block font-mono text-[11px] uppercase text-[#5c554e]"
            >
              Max Price
            </label>
            <input
              id="filter-max-price"
              type="number"
              min="0"
              step="0.01"
              value={filters.maxPrice ?? ''}
              onChange={(e) => setFilters((prev) => ({ ...prev, maxPrice: e.target.value }))}
              className="mt-1 w-full border border-[#181615] bg-[#f6f2ea] px-2 py-1.5 font-mono text-xs focus:border-[#e4572e] focus:outline-none"
            />
          </div>
        </div>

        <div className="flex items-center gap-2 sm:col-span-2 lg:col-span-6">
          <button
            type="submit"
            className="cursor-pointer bg-[#181615] px-4 py-1.5 font-mono text-xs uppercase tracking-wider text-[#fdfbf7] hover:bg-[#e4572e]"
          >
            Apply Filters
          </button>
          <button
            type="button"
            onClick={handleClear}
            className="cursor-pointer border border-[#181615] px-3 py-1.5 font-mono text-xs uppercase hover:bg-[#f6f2ea]"
          >
            Clear
          </button>
        </div>
      </form>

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
            onClick={() => void loadEvents(appliedFilters)}
            className="cursor-pointer border border-[#a63414] px-2.5 py-1 uppercase hover:bg-[#e4572e] hover:text-[#fdfbf7]"
          >
            Retry
          </button>
        </div>
      )}

      {!loading && !error && events.length === 0 && (
        <p className="border border-dashed border-[#181615] bg-[#fdfbf7] px-4 py-8 text-center font-mono text-xs uppercase text-[#5c554e]">
          {hasActiveFilters
            ? 'No upcoming events match these filters.'
            : 'No upcoming events scheduled right now.'}
        </p>
      )}

      {!loading && !error && events.length > 0 && (
        <div className="space-y-4">
          {events.map((event) => {
            const { date, time } = formatEventDate(event.starts_at)
            const soldOut = event.seats_available <= 0
            const started = new Date(event.starts_at).getTime() <= Date.now()
            const disabledReason = started
              ? 'Unavailable: event started'
              : soldOut
                ? 'Unavailable: sold out'
                : null
            const qty = getQuantity(event)
            const feedback = bookingFeedback[event.id]
            const isBooking = bookingEventId === event.id

            return (
              <article
                key={event.id}
                className="grid grid-cols-1 border border-[#181615] bg-[#fdfbf7] md:grid-cols-[1fr_240px]"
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

                  <div className="space-y-2">
                    <p
                      className={`font-mono text-xs uppercase ${
                        soldOut ? 'font-semibold text-[#e4572e]' : 'text-[#181615]'
                      }`}
                    >
                      {soldOut ? 'Sold out' : `${event.seats_available} seats left`}
                    </p>

                    {feedback && (
                      <p
                        role={feedback.ok ? 'status' : 'alert'}
                        className={`border px-2.5 py-1.5 font-mono text-xs ${
                          feedback.ok
                            ? 'border-[#181615] bg-[#f6f2ea] text-[#181615]'
                            : 'border-[#e4572e] bg-[#fdf1ed] text-[#a63414]'
                        }`}
                      >
                        {feedback.text}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex flex-col justify-between gap-4 border-t border-dashed border-[#181615] bg-[#f9f6ef] p-5 md:border-t-0 md:border-l">
                  <div className="flex items-start justify-between gap-4 md:block">
                    <div>
                      <p className="font-mono text-[11px] uppercase tracking-wider text-[#5c554e]">
                        Date &amp; Time
                      </p>
                      <p className="mt-1 font-mono text-sm font-medium">{date}</p>
                      <p className="font-mono text-xs text-[#5c554e]">{time}</p>
                    </div>

                    <div className="text-right md:mt-3 md:text-left">
                      <p className="font-mono text-[11px] uppercase tracking-wider text-[#5c554e]">
                        Admission
                      </p>
                      <p className="mt-0.5 font-mono text-xl font-semibold text-[#181615]">
                        {formatMoney(event.ticket_price)}
                      </p>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-center gap-2">
                      <div className="flex items-center border border-[#181615] bg-[#fdfbf7]">
                        <button
                          type="button"
                          aria-label="Decrease tickets"
                          disabled={Boolean(disabledReason) || qty <= 1}
                          onClick={() => stepQuantity(event, -1)}
                          className="cursor-pointer px-2.5 py-1 font-mono text-sm hover:bg-[#f6f2ea] disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          -
                        </button>
                        <span className="min-w-8 border-x border-[#181615] px-2 py-1 text-center font-mono text-xs font-semibold">
                          {qty}
                        </span>
                        <button
                          type="button"
                          aria-label="Increase tickets"
                          disabled={Boolean(disabledReason) || qty >= event.seats_available}
                          onClick={() => stepQuantity(event, 1)}
                          className="cursor-pointer px-2.5 py-1 font-mono text-sm hover:bg-[#f6f2ea] disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          +
                        </button>
                      </div>

                      <button
                        type="button"
                        disabled={Boolean(disabledReason) || isBooking}
                        onClick={() => void handleBook(event)}
                        className="flex-1 cursor-pointer bg-[#e4572e] px-3 py-1.5 font-mono text-xs font-semibold uppercase tracking-wider text-[#fdfbf7] hover:bg-[#c9441e] disabled:cursor-not-allowed disabled:bg-[#c7bfb2] disabled:text-[#5c554e]"
                      >
                        {isBooking ? 'Booking...' : 'Book'}
                      </button>
                    </div>

                    {disabledReason && (
                      <p className="font-mono text-[11px] uppercase text-[#a63414]">
                        {disabledReason}
                      </p>
                    )}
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
