import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

describe('Events list', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.restoreAllMocks()
    window.history.pushState({}, '', '/')
  })

  it('renders upcoming event ticket stubs with code, venue, price, and seats', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        jsonResponse([
          {
            id: 1,
            event_code: 'JAZZ-201',
            name: 'Midnight Brass Quartet',
            venue: 'Blue Note Hall',
            category: 'concert',
            starts_at: '2026-12-20T20:00:00Z',
            ticket_price: '45.00',
            seats_available: 84,
          },
          {
            id: 2,
            event_code: 'CON-889',
            name: 'String Quartet in D',
            venue: 'Conservatory Chapel',
            category: 'concert',
            starts_at: '2026-12-22T19:00:00Z',
            ticket_price: '54.00',
            seats_available: 0,
          },
        ]),
      ),
    )

    render(<App />)

    expect(await screen.findByText('Midnight Brass Quartet')).toBeInTheDocument()
    expect(screen.getByText('JAZZ-201')).toBeInTheDocument()
    expect(screen.getByText('Blue Note Hall')).toBeInTheDocument()
    expect(screen.getByText('$45.00')).toBeInTheDocument()
    expect(screen.getByText(/84 seats left/i)).toBeInTheDocument()
    expect(screen.getByText('String Quartet in D')).toBeInTheDocument()
    expect(screen.getByText(/^sold out$/i)).toBeInTheDocument()
  })

  it('shows empty state when no events are returned', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse([])))

    render(<App />)

    expect(await screen.findByText(/no upcoming events/i)).toBeInTheDocument()
  })

  it('shows error state when fetching events fails', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        jsonResponse({ error: { code: 'server_error', message: 'Database unavailable' } }, 500),
      ),
    )

    render(<App />)

    expect(await screen.findByRole('alert')).toHaveTextContent('Database unavailable')
  })

  it('submits text, category, date range, and price range filters to the API', async () => {
    const requestedUrls: string[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        requestedUrls.push(String(input))
        return jsonResponse([])
      }),
    )

    render(<App />)
    await screen.findByText(/no upcoming events/i)

    const user = userEvent.setup()
    await user.type(screen.getByLabelText(/search/i), 'jazz')
    await user.selectOptions(screen.getByLabelText(/category/i), 'concert')
    await user.type(screen.getByLabelText(/from date/i), '2026-12-18')
    await user.type(screen.getByLabelText(/to date/i), '2026-12-25')
    await user.type(screen.getByLabelText(/min price/i), '20')
    await user.type(screen.getByLabelText(/max price/i), '80')
    await user.click(screen.getByRole('button', { name: /apply filters/i }))

    const lastUrl = requestedUrls[requestedUrls.length - 1]
    expect(lastUrl).toContain('q=jazz')
    expect(lastUrl).toContain('category=concert')
    expect(lastUrl).toContain('starts_from=2026-12-18T00%3A00%3A00Z')
    expect(lastUrl).toContain('starts_to=2026-12-25T23%3A59%3A59Z')
    expect(lastUrl).toContain('min_price=20')
    expect(lastUrl).toContain('max_price=80')

    await user.click(screen.getByRole('button', { name: /clear/i }))
    expect(requestedUrls[requestedUrls.length - 1]).toMatch(/\/api\/events$/)
  })

  it('steps ticket quantity, books tickets, and disables Book with reason when sold out or started', async () => {
    localStorage.setItem('boxoffice_token', 'jwt-token')
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        if (url.endsWith('/api/auth/me')) {
          return jsonResponse({ id: 1, email: 'maya@example.com', name: 'Maya', role: 'customer' })
        }
        if (url.endsWith('/api/events')) {
          return jsonResponse([
            {
              id: 1,
              event_code: 'OPEN-1',
              name: 'Open Show',
              venue: 'Hall A',
              category: 'concert',
              starts_at: '2099-12-20T20:00:00Z',
              ticket_price: '30.00',
              seats_available: 5,
            },
            {
              id: 2,
              event_code: 'ZERO-1',
              name: 'Full Show',
              venue: 'Hall B',
              category: 'theatre',
              starts_at: '2099-12-21T20:00:00Z',
              ticket_price: '40.00',
              seats_available: 0,
            },
            {
              id: 3,
              event_code: 'PAST-1',
              name: 'Started Show',
              venue: 'Hall C',
              category: 'sports',
              starts_at: '2020-01-01T10:00:00Z',
              ticket_price: '25.00',
              seats_available: 12,
            },
          ])
        }
        if (url.endsWith('/api/bookings') && init?.method === 'POST') {
          expect(JSON.parse(String(init.body))).toEqual({ event_id: 1, tickets: 2 })
          return jsonResponse(
            {
              id: 99,
              user_id: 1,
              event_id: 1,
              event_code: 'OPEN-1',
              event_name: 'Open Show',
              venue: 'Hall A',
              event_starts_at: '2099-12-20T20:00:00Z',
              tickets: 2,
              total_price: '60.00',
              booked_at: '2026-12-13T12:00:00Z',
              status: 'confirmed',
            },
            201,
          )
        }
        return jsonResponse({}, 404)
      }),
    )

    render(<App />)

    await screen.findByText('Open Show')
    const bookButtons = screen.getAllByRole('button', { name: /^book$/i })
    expect(bookButtons[0]).toBeEnabled()
    expect(bookButtons[1]).toBeDisabled()
    expect(bookButtons[2]).toBeDisabled()
    expect(screen.getByText(/unavailable: sold out/i)).toBeInTheDocument()
    expect(screen.getByText(/unavailable: event started/i)).toBeInTheDocument()

    const user = userEvent.setup()
    await user.click(screen.getAllByRole('button', { name: /increase tickets/i })[0])
    await user.click(bookButtons[0])

    expect(await screen.findByText(/booked 2 tickets/i)).toBeInTheDocument()
    expect(screen.getByText(/3 seats left/i)).toBeInTheDocument()
  })
})
