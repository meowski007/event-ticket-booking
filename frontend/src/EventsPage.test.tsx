import { render, screen } from '@testing-library/react'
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
    expect(screen.getByText(/sold out/i)).toBeInTheDocument()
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
})
