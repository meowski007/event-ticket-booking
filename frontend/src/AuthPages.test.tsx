import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

describe('Auth pages and token handling', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.restoreAllMocks()
  })

  it('logs in, stores token, and sends bearer header on subsequent requests', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/api/auth/login') && init?.method === 'POST') {
        return jsonResponse({
          access_token: 'jwt-abc-123',
          token_type: 'bearer',
          user: { id: 1, email: 'maya@example.com', name: 'Maya', role: 'customer' },
        })
      }
      if (url.endsWith('/api/events')) {
        return jsonResponse([])
      }
      if (url.endsWith('/api/auth/me')) {
        expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer jwt-abc-123')
        return jsonResponse({ id: 1, email: 'maya@example.com', name: 'Maya', role: 'customer' })
      }
      return jsonResponse({}, 404)
    })
    vi.stubGlobal('fetch', fetchMock)

    window.history.pushState({}, '', '/login')
    render(<App />)

    const user = userEvent.setup()
    await user.type(screen.getByLabelText(/email/i), 'maya@example.com')
    await user.type(screen.getByLabelText(/password/i), 'secret123')
    await user.click(screen.getByRole('button', { name: /sign in/i }))

    await waitFor(() => {
      expect(localStorage.getItem('boxoffice_token')).toBe('jwt-abc-123')
    })
    expect(await screen.findByText(/maya/i)).toBeInTheDocument()
  })

  it('shows server error message on failed registration', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/api/auth/register') && init?.method === 'POST') {
        return jsonResponse(
          { error: { code: 'email_already_registered', message: 'Email is already registered' } },
          409,
        )
      }
      return jsonResponse([])
    })
    vi.stubGlobal('fetch', fetchMock)

    window.history.pushState({}, '', '/register')
    render(<App />)

    const user = userEvent.setup()
    await user.type(screen.getByLabelText(/name/i), 'Maya')
    await user.type(screen.getByLabelText(/email/i), 'maya@example.com')
    await user.type(screen.getByLabelText(/password/i), 'secret123')
    await user.click(screen.getByRole('button', { name: /create account/i }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Email is already registered')
  })
})
