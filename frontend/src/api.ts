const TOKEN_KEY = 'boxoffice_token'
const API_BASE = (import.meta.env.VITE_API_URL as string | undefined) ?? ''

export interface User {
  id: number
  email: string
  name: string
  role: 'customer' | 'admin'
}

export interface TokenResponse {
  access_token: string
  token_type: string
  user: User
}

export class ApiError extends Error {
  status: number
  code: string

  constructor(status: number, code: string, message: string) {
    super(message)
    this.status = status
    this.code = code
  }
}

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_KEY)
}

export function setStoredToken(token: string): void {
  localStorage.setItem(TOKEN_KEY, token)
}

export function clearStoredToken(): void {
  localStorage.removeItem(TOKEN_KEY)
}

export async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers)
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json')
  }
  const token = getStoredToken()
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`)
  }

  const response = await fetch(`${API_BASE}${path}`, { ...init, headers })

  if (!response.ok) {
    let code = `http_${response.status}`
    let message = `Request failed (${response.status})`
    try {
      const payload = (await response.json()) as {
        error?: { code?: string; message?: string }
      }
      if (payload.error?.code) code = payload.error.code
      if (payload.error?.message) message = payload.error.message
    } catch {
      // Non-JSON error body; keep fallback message.
    }
    if (response.status === 401 && token && !path.endsWith('/api/auth/login')) {
      clearStoredToken()
    }
    throw new ApiError(response.status, code, message)
  }

  if (response.status === 204) {
    return undefined as T
  }
  return (await response.json()) as T
}

export async function login(email: string, password: string): Promise<TokenResponse> {
  const result = await apiRequest<TokenResponse>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  })
  setStoredToken(result.access_token)
  return result
}

export async function registerAccount(
  name: string,
  email: string,
  password: string,
): Promise<User> {
  return apiRequest<User>('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({ name, email, password }),
  })
}

export async function fetchMe(): Promise<User> {
  return apiRequest<User>('/api/auth/me')
}

export type EventCategory = 'concert' | 'conference' | 'sports' | 'theatre'

export interface EventItem {
  id: number
  event_code: string
  name: string
  venue: string
  category: EventCategory
  starts_at: string
  ticket_price: string
  seats_available: number
}

export interface EventFilters {
  q?: string
  category?: string
  startsFrom?: string
  startsTo?: string
  minPrice?: string
  maxPrice?: string
}

export async function fetchEvents(filters: EventFilters = {}): Promise<EventItem[]> {
  const params = new URLSearchParams()
  if (filters.q?.trim()) params.set('q', filters.q.trim())
  if (filters.category) params.set('category', filters.category)
  if (filters.startsFrom) params.set('starts_from', `${filters.startsFrom}T00:00:00Z`)
  if (filters.startsTo) params.set('starts_to', `${filters.startsTo}T23:59:59Z`)
  if (filters.minPrice?.trim()) params.set('min_price', filters.minPrice.trim())
  if (filters.maxPrice?.trim()) params.set('max_price', filters.maxPrice.trim())
  const query = params.toString()
  return apiRequest<EventItem[]>(query ? `/api/events?${query}` : '/api/events')
}

export interface BookingItem {
  id: number
  user_id: number
  event_id: number
  event_code: string
  event_name: string
  venue: string
  event_starts_at: string
  tickets: number
  total_price: string
  booked_at: string
  status: 'confirmed' | 'cancelled'
}

export async function createBooking(eventId: number, tickets: number): Promise<BookingItem> {
  return apiRequest<BookingItem>('/api/bookings', {
    method: 'POST',
    body: JSON.stringify({ event_id: eventId, tickets }),
  })
}

export async function fetchMyBookings(): Promise<BookingItem[]> {
  return apiRequest<BookingItem[]>('/api/bookings/me')
}

export async function cancelBooking(bookingId: number): Promise<BookingItem> {
  return apiRequest<BookingItem>(`/api/bookings/${bookingId}/cancel`, {
    method: 'POST',
  })
}

export interface EventPayload {
  event_code: string
  name: string
  venue: string
  category: EventCategory
  starts_at: string
  ticket_price: string
  seats_available: number
}

export async function createEvent(payload: EventPayload): Promise<EventItem> {
  return apiRequest<EventItem>('/api/events', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export async function updateEvent(eventId: number, payload: EventPayload): Promise<EventItem> {
  return apiRequest<EventItem>(`/api/events/${eventId}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  })
}

export async function deleteEvent(eventId: number): Promise<void> {
  await apiRequest<void>(`/api/events/${eventId}`, {
    method: 'DELETE',
  })
}

export async function addEventSeats(eventId: number, seats: number): Promise<EventItem> {
  return apiRequest<EventItem>(`/api/events/${eventId}/add-seats`, {
    method: 'POST',
    body: JSON.stringify({ seats }),
  })
}
