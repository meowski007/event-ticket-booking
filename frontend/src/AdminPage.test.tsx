import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

describe('Admin page', () => {
  beforeEach(() => {
    localStorage.clear()
    localStorage.setItem('boxoffice_token', 'admin-jwt')
    vi.restoreAllMocks()
    window.history.pushState({}, '', '/admin')
  })

  it('creates, edits, adds seats to, and deletes an event', async () => {
    let events = [
      {
        id: 1,
        event_code: 'EXISTING-1',
        name: 'Existing Concert',
        venue: 'Old Hall',
        category: 'concert',
        starts_at: '2099-12-20T20:00:00Z',
        ticket_price: '40.00',
        seats_available: 10,
      },
    ]

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        if (url.endsWith('/api/auth/me')) {
          return jsonResponse({ id: 9, email: 'admin@example.com', name: 'Admin', role: 'admin' })
        }
        if (url.endsWith('/api/events') && (!init?.method || init.method === 'GET')) {
          return jsonResponse(events)
        }
        if (url.endsWith('/api/events') && init?.method === 'POST') {
          const body = JSON.parse(String(init.body))
          const created = { id: 2, ...body, ticket_price: String(body.ticket_price) }
          events = [...events, created]
          return jsonResponse(created, 201)
        }
        if (url.endsWith('/api/events/1') && init?.method === 'PUT') {
          const body = JSON.parse(String(init.body))
          const updated = { id: 1, ...body, ticket_price: String(body.ticket_price) }
          events = events.map((e) => (e.id === 1 ? updated : e))
          return jsonResponse(updated)
        }
        if (url.endsWith('/api/events/1/add-seats') && init?.method === 'POST') {
          const body = JSON.parse(String(init.body))
          const target = events.find((e) => e.id === 1)!
          const updated = { ...target, seats_available: target.seats_available + body.seats }
          events = events.map((e) => (e.id === 1 ? updated : e))
          return jsonResponse(updated)
        }
        if (url.endsWith('/api/events/1') && init?.method === 'DELETE') {
          events = events.filter((e) => e.id !== 1)
          return new Response(null, { status: 204 })
        }
        return jsonResponse({}, 404)
      }),
    )

    render(<App />)
    expect(await screen.findByText('Existing Concert')).toBeInTheDocument()

    const user = userEvent.setup()

    // Create event
    await user.type(screen.getByLabelText(/event code/i), 'NEW-101')
    await user.type(screen.getByLabelText(/^name$/i), 'New Symphony')
    await user.type(screen.getByLabelText(/venue/i), 'Grand Hall')
    await user.selectOptions(screen.getByLabelText(/category/i), 'concert')
    await user.type(screen.getByLabelText(/starts at/i), '2099-12-22T19:30')
    await user.type(screen.getByLabelText(/ticket price/i), '75.00')
    await user.type(screen.getByLabelText(/seats available/i), '50')
    await user.click(screen.getByRole('button', { name: /create event/i }))

    expect(await screen.findByText('New Symphony')).toBeInTheDocument()

    // Add seats to Existing Concert
    const existingRow = screen.getByTestId('admin-event-1')
    await user.type(within(existingRow).getByLabelText(/add seats/i), '15')
    await user.click(within(existingRow).getByRole('button', { name: /add seats/i }))
    expect(await within(existingRow).findByText(/25 seats/i)).toBeInTheDocument()

    // Edit Existing Concert
    await user.click(within(existingRow).getByRole('button', { name: /edit/i }))
    const nameInput = screen.getByLabelText(/^name$/i)
    await user.clear(nameInput)
    await user.type(nameInput, 'Renamed Concert')
    await user.click(screen.getByRole('button', { name: /save changes/i }))
    expect(await screen.findByText('Renamed Concert')).toBeInTheDocument()

    // Delete Existing Concert
    await user.click(
      within(screen.getByTestId('admin-event-1')).getByRole('button', { name: /delete/i }),
    )
    expect(screen.queryByText('Renamed Concert')).not.toBeInTheDocument()
  })

  it('blocks non-admin users from the admin view', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        if (String(input).endsWith('/api/auth/me')) {
          return jsonResponse({ id: 2, email: 'maya@example.com', name: 'Maya', role: 'customer' })
        }
        return jsonResponse([])
      }),
    )

    render(<App />)

    expect(await screen.findByText(/admin access required/i)).toBeInTheDocument()
  })
})
