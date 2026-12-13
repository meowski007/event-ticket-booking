import { FormEvent, useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  addEventSeats,
  ApiError,
  createEvent,
  deleteEvent,
  EventCategory,
  EventItem,
  EventPayload,
  fetchEvents,
  updateEvent,
  User,
} from './api'
import { formatEventDate, formatMoney, toDateTimeLocal } from './format'

interface AdminPageProps {
  user: User | null
  authLoading: boolean
}

interface FormState {
  event_code: string
  name: string
  venue: string
  category: EventCategory
  starts_at: string
  ticket_price: string
  seats_available: string
}

const EMPTY_FORM: FormState = {
  event_code: '',
  name: '',
  venue: '',
  category: 'concert',
  starts_at: '',
  ticket_price: '',
  seats_available: '',
}

export function AdminPage({ user, authLoading }: AdminPageProps) {
  const [events, setEvents] = useState<EventItem[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [editingId, setEditingId] = useState<number | null>(null)
  const [form, setForm] = useState<FormState>(EMPTY_FORM)
  const [formError, setFormError] = useState<string | null>(null)
  const [formStatus, setFormStatus] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [seatInputs, setSeatInputs] = useState<Record<number, string>>({})
  const [rowFeedback, setRowFeedback] = useState<Record<number, string>>({})

  const loadEvents = useCallback(async () => {
    setLoading(true)
    setLoadError(null)
    try {
      const items = await fetchEvents()
      setEvents(items)
    } catch (err) {
      setLoadError(err instanceof ApiError ? err.message : 'Unable to load events.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (authLoading || user?.role !== 'admin') {
      if (!authLoading) setLoading(false)
      return
    }
    void loadEvents()
  }, [authLoading, loadEvents, user])

  function startEdit(item: EventItem) {
    setEditingId(item.id)
    setForm({
      event_code: item.event_code,
      name: item.name,
      venue: item.venue,
      category: item.category,
      starts_at: toDateTimeLocal(item.starts_at),
      ticket_price: item.ticket_price,
      seats_available: String(item.seats_available),
    })
    setFormError(null)
    setFormStatus(null)
  }

  function resetForm() {
    setEditingId(null)
    setForm(EMPTY_FORM)
  }

  async function handleFormSubmit(event: FormEvent) {
    event.preventDefault()
    setFormError(null)
    setFormStatus(null)

    const seats = Number(form.seats_available)
    if (!Number.isInteger(seats) || seats < 0) {
      setFormError('Seats available must be a whole number of 0 or more.')
      return
    }

    const payload: EventPayload = {
      event_code: form.event_code.trim(),
      name: form.name.trim(),
      venue: form.venue.trim(),
      category: form.category,
      starts_at: new Date(form.starts_at).toISOString(),
      ticket_price: form.ticket_price.trim(),
      seats_available: seats,
    }

    setSubmitting(true)
    try {
      if (editingId === null) {
        const created = await createEvent(payload)
        setEvents((prev) => [...prev, created])
        setFormStatus(`Created ${created.event_code}.`)
      } else {
        const updated = await updateEvent(editingId, payload)
        setEvents((prev) => prev.map((item) => (item.id === editingId ? updated : item)))
        setFormStatus(`Updated ${updated.event_code}.`)
      }
      resetForm()
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Unable to save event.')
    } finally {
      setSubmitting(false)
    }
  }

  async function handleAddSeats(eventId: number) {
    const raw = seatInputs[eventId] ?? ''
    const seats = Number(raw)
    if (!Number.isInteger(seats) || seats < 1) {
      setRowFeedback((prev) => ({ ...prev, [eventId]: 'Enter a positive integer.' }))
      return
    }
    setRowFeedback((prev) => {
      const copy = { ...prev }
      delete copy[eventId]
      return copy
    })
    try {
      const updated = await addEventSeats(eventId, seats)
      setEvents((prev) => prev.map((item) => (item.id === eventId ? updated : item)))
      setSeatInputs((prev) => ({ ...prev, [eventId]: '' }))
    } catch (err) {
      setRowFeedback((prev) => ({
        ...prev,
        [eventId]: err instanceof ApiError ? err.message : 'Could not add seats.',
      }))
    }
  }

  async function handleDelete(eventId: number) {
    setRowFeedback((prev) => {
      const copy = { ...prev }
      delete copy[eventId]
      return copy
    })
    try {
      await deleteEvent(eventId)
      setEvents((prev) => prev.filter((item) => item.id !== eventId))
      if (editingId === eventId) resetForm()
    } catch (err) {
      setRowFeedback((prev) => ({
        ...prev,
        [eventId]: err instanceof ApiError ? err.message : 'Could not delete event.',
      }))
    }
  }

  if (!authLoading && user?.role !== 'admin') {
    return (
      <section className="mx-auto max-w-md border border-[#181615] bg-[#fdfbf7] p-6 text-center">
        <p className="font-mono text-xs uppercase text-[#a63414]">Admin access required.</p>
        <Link
          to="/"
          className="mt-4 inline-block border border-[#181615] px-4 py-2 font-mono text-xs uppercase hover:bg-[#181615] hover:text-[#fdfbf7]"
        >
          Back to Events
        </Link>
      </section>
    )
  }

  return (
    <section aria-label="Box Office Admin" className="space-y-8">
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[#181615] pb-3">
        <h1 className="font-display text-3xl font-bold uppercase tracking-tight">
          Box Office Admin
        </h1>
        <span className="font-mono text-xs uppercase text-[#5c554e]">
          {loading ? 'Loading...' : `${events.length} upcoming`}
        </span>
      </div>

      <form
        onSubmit={handleFormSubmit}
        className="space-y-4 border border-[#181615] bg-[#fdfbf7] p-5"
      >
        <div className="flex items-center justify-between border-b border-dashed border-[#c7bfb2] pb-3">
          <h2 className="font-display text-xl font-bold uppercase tracking-tight">
            {editingId === null ? 'New Event' : 'Edit Event'}
          </h2>
          {editingId !== null && (
            <button
              type="button"
              onClick={resetForm}
              className="cursor-pointer border border-[#181615] px-2.5 py-1 font-mono text-xs uppercase hover:bg-[#f6f2ea]"
            >
              Cancel Edit
            </button>
          )}
        </div>

        {formError && (
          <p
            role="alert"
            className="border border-[#e4572e] bg-[#fdf1ed] px-3 py-2 font-mono text-xs text-[#a63414]"
          >
            {formError}
          </p>
        )}

        {formStatus && (
          <p
            role="status"
            className="border border-[#181615] bg-[#f6f2ea] px-3 py-2 font-mono text-xs text-[#181615]"
          >
            {formStatus}
          </p>
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <label
              htmlFor="admin-code"
              className="block font-mono text-[11px] uppercase text-[#5c554e]"
            >
              Event Code
            </label>
            <input
              id="admin-code"
              type="text"
              required
              value={form.event_code}
              onChange={(e) => setForm((prev) => ({ ...prev, event_code: e.target.value }))}
              className="mt-1 w-full border border-[#181615] bg-[#f6f2ea] px-2.5 py-1.5 font-mono text-sm focus:border-[#e4572e] focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="admin-name"
              className="block font-mono text-[11px] uppercase text-[#5c554e]"
            >
              Name
            </label>
            <input
              id="admin-name"
              type="text"
              required
              value={form.name}
              onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
              className="mt-1 w-full border border-[#181615] bg-[#f6f2ea] px-2.5 py-1.5 text-sm focus:border-[#e4572e] focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="admin-venue"
              className="block font-mono text-[11px] uppercase text-[#5c554e]"
            >
              Venue
            </label>
            <input
              id="admin-venue"
              type="text"
              required
              value={form.venue}
              onChange={(e) => setForm((prev) => ({ ...prev, venue: e.target.value }))}
              className="mt-1 w-full border border-[#181615] bg-[#f6f2ea] px-2.5 py-1.5 text-sm focus:border-[#e4572e] focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="admin-category"
              className="block font-mono text-[11px] uppercase text-[#5c554e]"
            >
              Category
            </label>
            <select
              id="admin-category"
              value={form.category}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, category: e.target.value as EventCategory }))
              }
              className="mt-1 w-full border border-[#181615] bg-[#f6f2ea] px-2.5 py-1.5 text-sm focus:border-[#e4572e] focus:outline-none"
            >
              <option value="concert">Concert</option>
              <option value="conference">Conference</option>
              <option value="sports">Sports</option>
              <option value="theatre">Theatre</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="admin-starts-at"
              className="block font-mono text-[11px] uppercase text-[#5c554e]"
            >
              Starts At
            </label>
            <input
              id="admin-starts-at"
              type="datetime-local"
              required
              value={form.starts_at}
              onChange={(e) => setForm((prev) => ({ ...prev, starts_at: e.target.value }))}
              className="mt-1 w-full border border-[#181615] bg-[#f6f2ea] px-2.5 py-1.5 font-mono text-xs focus:border-[#e4572e] focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label
                htmlFor="admin-price"
                className="block font-mono text-[11px] uppercase text-[#5c554e]"
              >
                Ticket Price
              </label>
              <input
                id="admin-price"
                type="number"
                required
                min="0"
                step="0.01"
                value={form.ticket_price}
                onChange={(e) => setForm((prev) => ({ ...prev, ticket_price: e.target.value }))}
                className="mt-1 w-full border border-[#181615] bg-[#f6f2ea] px-2.5 py-1.5 font-mono text-sm focus:border-[#e4572e] focus:outline-none"
              />
            </div>
            <div>
              <label
                htmlFor="admin-seats"
                className="block font-mono text-[11px] uppercase text-[#5c554e]"
              >
                Seats Available
              </label>
              <input
                id="admin-seats"
                type="number"
                required
                min="0"
                step="1"
                value={form.seats_available}
                onChange={(e) => setForm((prev) => ({ ...prev, seats_available: e.target.value }))}
                className="mt-1 w-full border border-[#181615] bg-[#f6f2ea] px-2.5 py-1.5 font-mono text-sm focus:border-[#e4572e] focus:outline-none"
              />
            </div>
          </div>
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="cursor-pointer bg-[#e4572e] px-5 py-2 font-mono text-xs font-semibold uppercase tracking-wider text-[#fdfbf7] hover:bg-[#c9441e] disabled:cursor-not-allowed disabled:opacity-50"
        >
          {submitting ? 'Saving...' : editingId === null ? 'Create Event' : 'Save Changes'}
        </button>
      </form>

      {loading && (
        <p className="border border-[#181615] bg-[#fdfbf7] px-4 py-6 font-mono text-xs uppercase text-[#5c554e]">
          Loading events...
        </p>
      )}

      {!loading && loadError && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 border border-[#e4572e] bg-[#fdf1ed] px-4 py-3 font-mono text-xs text-[#a63414]"
        >
          <span>{loadError}</span>
          <button
            type="button"
            onClick={() => void loadEvents()}
            className="cursor-pointer border border-[#a63414] px-2.5 py-1 uppercase hover:bg-[#e4572e] hover:text-[#fdfbf7]"
          >
            Retry
          </button>
        </div>
      )}

      {!loading && !loadError && events.length === 0 && (
        <p className="border border-dashed border-[#181615] bg-[#fdfbf7] px-4 py-8 text-center font-mono text-xs uppercase text-[#5c554e]">
          No upcoming events on the ledger.
        </p>
      )}

      {!loading && !loadError && events.length > 0 && (
        <div className="space-y-3">
          {events.map((item) => {
            const { date, time } = formatEventDate(item.starts_at)
            return (
              <article
                key={item.id}
                data-testid={`admin-event-${item.id}`}
                className="flex flex-col justify-between gap-4 border border-[#181615] bg-[#fdfbf7] p-4 lg:flex-row lg:items-center"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2 font-mono text-xs uppercase">
                    <span className="border border-[#181615] px-1.5 py-0.5 font-semibold">
                      {item.event_code}
                    </span>
                    <span className="text-[#5c554e]">{item.category}</span>
                    <span className="text-[#5c554e]">
                      {date} {time}
                    </span>
                  </div>
                  <h3 className="font-display text-xl font-bold uppercase tracking-tight">
                    {item.name}
                  </h3>
                  <p className="font-mono text-xs text-[#5c554e]">
                    {item.venue} · {formatMoney(item.ticket_price)} · {item.seats_available} seats
                  </p>
                  {rowFeedback[item.id] && (
                    <p role="alert" className="font-mono text-xs text-[#a63414]">
                      {rowFeedback[item.id]}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex items-center">
                    <label htmlFor={`seats-${item.id}`} className="sr-only">
                      Add seats
                    </label>
                    <input
                      id={`seats-${item.id}`}
                      type="number"
                      min="1"
                      step="1"
                      placeholder="+Seats"
                      value={seatInputs[item.id] ?? ''}
                      onChange={(e) =>
                        setSeatInputs((prev) => ({ ...prev, [item.id]: e.target.value }))
                      }
                      className="w-20 border border-[#181615] bg-[#f6f2ea] px-2 py-1 font-mono text-xs focus:border-[#e4572e] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => void handleAddSeats(item.id)}
                      className="cursor-pointer border border-l-0 border-[#181615] bg-[#181615] px-2.5 py-1 font-mono text-xs uppercase text-[#fdfbf7] hover:bg-[#e4572e]"
                    >
                      Add Seats
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => startEdit(item)}
                    className="cursor-pointer border border-[#181615] px-3 py-1 font-mono text-xs uppercase hover:bg-[#181615] hover:text-[#fdfbf7]"
                  >
                    Edit
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleDelete(item.id)}
                    className="cursor-pointer border border-[#e4572e] px-3 py-1 font-mono text-xs uppercase text-[#a63414] hover:bg-[#e4572e] hover:text-[#fdfbf7]"
                  >
                    Delete
                  </button>
                </div>
              </article>
            )
          })}
        </div>
      )}
    </section>
  )
}
