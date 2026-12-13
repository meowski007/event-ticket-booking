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

describe('My Bookings page', () => {
  beforeEach(() => {
    localStorage.clear()
    localStorage.setItem('boxoffice_token', 'jwt-token')
    vi.restoreAllMocks()
    window.history.pushState({}, '', '/bookings')
  })

  it('shows Cancel only on confirmed upcoming bookings and updates status on cancel', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        if (url.endsWith('/api/auth/me')) {
          return jsonResponse({ id: 1, email: 'maya@example.com', name: 'Maya', role: 'customer' })
        }
        if (url.endsWith('/api/bookings/me')) {
          return jsonResponse([
            {
              id: 10,
              user_id: 1,
              event_id: 1,
              event_code: 'UP-1',
              event_name: 'Upcoming Concert',
              venue: 'Blue Note Hall',
              event_starts_at: '2099-12-20T20:00:00Z',
              tickets: 2,
              total_price: '90.00',
              booked_at: '2026-12-13T12:00:00Z',
              status: 'confirmed',
            },
            {
              id: 11,
              user_id: 1,
              event_id: 2,
              event_code: 'OLD-1',
              event_name: 'Started Show',
              venue: 'Old Hall',
              event_starts_at: '2020-01-01T12:00:00Z',
              tickets: 1,
              total_price: '30.00',
              booked_at: '2020-01-01T10:00:00Z',
              status: 'confirmed',
            },
            {
              id: 12,
              user_id: 1,
              event_id: 3,
              event_code: 'CXL-1',
              event_name: 'Cancelled Play',
              venue: 'Lyric Hall',
              event_starts_at: '2099-12-25T20:00:00Z',
              tickets: 3,
              total_price: '120.00',
              booked_at: '2026-12-13T12:00:00Z',
              status: 'cancelled',
            },
          ])
        }
        if (url.endsWith('/api/bookings/10/cancel') && init?.method === 'POST') {
          return jsonResponse({
            id: 10,
            user_id: 1,
            event_id: 1,
            event_code: 'UP-1',
            event_name: 'Upcoming Concert',
            venue: 'Blue Note Hall',
            event_starts_at: '2099-12-20T20:00:00Z',
            tickets: 2,
            total_price: '90.00',
            booked_at: '2026-12-13T12:00:00Z',
            status: 'cancelled',
          })
        }
        return jsonResponse([])
      }),
    )

    render(<App />)

    expect(await screen.findByText('Upcoming Concert')).toBeInTheDocument()
    expect(screen.getByText('Started Show')).toBeInTheDocument()
    expect(screen.getByText('Cancelled Play')).toBeInTheDocument()

    const cancelButtons = screen.getAllByRole('button', { name: /cancel booking/i })
    expect(cancelButtons).toHaveLength(1)

    const user = userEvent.setup()
    await user.click(cancelButtons[0])

    expect(await screen.findAllByText(/^cancelled$/i)).toHaveLength(2)
    expect(screen.queryByRole('button', { name: /cancel booking/i })).not.toBeInTheDocument()
  })

  it('shows empty state when user has no bookings', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input)
        if (url.endsWith('/api/auth/me')) {
          return jsonResponse({ id: 1, email: 'maya@example.com', name: 'Maya', role: 'customer' })
        }
        if (url.endsWith('/api/bookings/me')) {
          return jsonResponse([])
        }
        return jsonResponse([])
      }),
    )

    render(<App />)

    expect(await screen.findByText(/no bookings yet/i)).toBeInTheDocument()
  })
})
