import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ApiError, BookingItem, cancelBooking, fetchMyBookings, User } from './api'
import { formatEventDate, formatMoney } from './format'

interface BookingsPageProps {
  user: User | null
  authLoading: boolean
}

export function BookingsPage({ user, authLoading }: BookingsPageProps) {
  const [bookings, setBookings] = useState<BookingItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [cancellingId, setCancellingId] = useState<number | null>(null)
  const [cancelError, setCancelError] = useState<Record<number, string>>({})

  const loadBookings = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const items = await fetchMyBookings()
      setBookings(items)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load bookings.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (authLoading) return
    if (!user) {
      setLoading(false)
      return
    }
    void loadBookings()
  }, [authLoading, loadBookings, user])

  async function handleCancel(bookingId: number) {
    setCancellingId(bookingId)
    setCancelError((prev) => {
      const copy = { ...prev }
      delete copy[bookingId]
      return copy
    })
    try {
      const updated = await cancelBooking(bookingId)
      setBookings((prev) => prev.map((item) => (item.id === bookingId ? updated : item)))
    } catch (err) {
      setCancelError((prev) => ({
        ...prev,
        [bookingId]: err instanceof ApiError ? err.message : 'Could not cancel booking.',
      }))
    } finally {
      setCancellingId(null)
    }
  }

  if (!authLoading && !user) {
    return (
      <section className="mx-auto max-w-md border border-[#181615] bg-[#fdfbf7] p-6 text-center">
        <p className="font-mono text-xs uppercase text-[#5c554e]">Sign in to view your passes.</p>
        <Link
          to="/login"
          className="mt-4 inline-block bg-[#e4572e] px-4 py-2 font-mono text-xs uppercase text-[#fdfbf7] hover:bg-[#c9441e]"
        >
          Sign In
        </Link>
      </section>
    )
  }

  return (
    <section aria-label="My Bookings" className="space-y-6">
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[#181615] pb-3">
        <h1 className="font-display text-3xl font-bold uppercase tracking-tight">My Bookings</h1>
        <span className="font-mono text-xs uppercase text-[#5c554e]">
          {loading ? 'Loading...' : `${bookings.length} issued`}
        </span>
      </div>

      {loading && (
        <p className="border border-[#181615] bg-[#fdfbf7] px-4 py-6 font-mono text-xs uppercase text-[#5c554e]">
          Loading your bookings...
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
            onClick={() => void loadBookings()}
            className="cursor-pointer border border-[#a63414] px-2.5 py-1 uppercase hover:bg-[#e4572e] hover:text-[#fdfbf7]"
          >
            Retry
          </button>
        </div>
      )}

      {!loading && !error && bookings.length === 0 && (
        <div className="border border-dashed border-[#181615] bg-[#fdfbf7] px-4 py-8 text-center">
          <p className="font-mono text-xs uppercase text-[#5c554e]">You have no bookings yet.</p>
          <Link
            to="/"
            className="mt-3 inline-block border border-[#181615] px-3 py-1.5 font-mono text-xs uppercase hover:bg-[#181615] hover:text-[#fdfbf7]"
          >
            Browse Events
          </Link>
        </div>
      )}

      {!loading && !error && bookings.length > 0 && (
        <div className="space-y-4">
          {bookings.map((booking) => {
            const { date, time } = formatEventDate(booking.event_starts_at)
            const hasStarted = new Date(booking.event_starts_at).getTime() <= Date.now()
            const canCancel = booking.status === 'confirmed' && !hasStarted
            const rowError = cancelError[booking.id]

            return (
              <article
                key={booking.id}
                className="grid grid-cols-1 border border-[#181615] bg-[#fdfbf7] md:grid-cols-[1fr_240px]"
              >
                <div className="flex flex-col justify-between gap-4 p-5">
                  <div>
                    <div className="flex flex-wrap items-center gap-2 font-mono text-xs uppercase">
                      <span className="border border-[#181615] px-1.5 py-0.5 font-semibold">
                        {booking.event_code}
                      </span>
                      <span
                        className={`px-1.5 py-0.5 font-semibold ${
                          booking.status === 'cancelled'
                            ? 'border border-[#c7bfb2] text-[#5c554e]'
                            : 'bg-[#181615] text-[#fdfbf7]'
                        }`}
                      >
                        {booking.status}
                      </span>
                    </div>
                    <h2 className="mt-2 font-display text-2xl font-bold uppercase tracking-tight">
                      {booking.event_name}
                    </h2>
                    <p className="mt-1 text-sm text-[#5c554e]">{booking.venue}</p>
                  </div>

                  <div className="space-y-1">
                    <p className="font-mono text-xs uppercase text-[#181615]">
                      {booking.tickets} {booking.tickets === 1 ? 'ticket' : 'tickets'}
                    </p>
                    {rowError && (
                      <p
                        role="alert"
                        className="border border-[#e4572e] bg-[#fdf1ed] px-2.5 py-1 font-mono text-xs text-[#a63414]"
                      >
                        {rowError}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex flex-col justify-between gap-4 border-t border-dashed border-[#181615] bg-[#f9f6ef] p-5 md:border-t-0 md:border-l">
                  <div className="flex items-start justify-between gap-4 md:block">
                    <div>
                      <p className="font-mono text-[11px] uppercase tracking-wider text-[#5c554e]">
                        Event Time
                      </p>
                      <p className="mt-1 font-mono text-sm font-medium">{date}</p>
                      <p className="font-mono text-xs text-[#5c554e]">{time}</p>
                    </div>

                    <div className="text-right md:mt-3 md:text-left">
                      <p className="font-mono text-[11px] uppercase tracking-wider text-[#5c554e]">
                        Total Paid
                      </p>
                      <p className="mt-0.5 font-mono text-xl font-semibold text-[#181615]">
                        {formatMoney(booking.total_price)}
                      </p>
                    </div>
                  </div>

                  <div>
                    {canCancel ? (
                      <button
                        type="button"
                        disabled={cancellingId === booking.id}
                        onClick={() => void handleCancel(booking.id)}
                        className="w-full cursor-pointer border border-[#e4572e] px-3 py-1.5 font-mono text-xs font-semibold uppercase tracking-wider text-[#a63414] hover:bg-[#e4572e] hover:text-[#fdfbf7] disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {cancellingId === booking.id ? 'Cancelling...' : 'Cancel Booking'}
                      </button>
                    ) : (
                      <p className="font-mono text-[11px] uppercase text-[#5c554e]">
                        {booking.status === 'cancelled'
                          ? 'Booking cancelled'
                          : 'Event started — cannot cancel'}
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
