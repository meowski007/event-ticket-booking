import { useEffect, useState } from 'react'
import { BrowserRouter, Link, Route, Routes } from 'react-router-dom'
import { AdminPage } from './AdminPage'
import { clearStoredToken, fetchMe, getStoredToken, User } from './api'
import { LoginPage, RegisterPage } from './AuthPages'
import { BookingsPage } from './BookingsPage'
import { EventsPage } from './EventsPage'

export default function App() {
  const [user, setUser] = useState<User | null>(null)
  const [authLoading, setAuthLoading] = useState(() => Boolean(getStoredToken()))

  useEffect(() => {
    if (!getStoredToken()) return
    let active = true
    fetchMe()
      .then((me) => {
        if (active) setUser(me)
      })
      .catch(() => {
        clearStoredToken()
      })
      .finally(() => {
        if (active) setAuthLoading(false)
      })
    return () => {
      active = false
    }
  }, [])

  function handleSignOut() {
    clearStoredToken()
    setUser(null)
  }

  return (
    <BrowserRouter>
      <div className="min-h-screen bg-[#f6f2ea] text-[#181615]">
        <header className="border-b border-[#181615] bg-[#fdfbf7]">
          <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-3">
            <div className="flex items-center gap-5">
              <Link to="/" className="font-display text-2xl font-bold uppercase tracking-wide">
                Box Office
              </Link>
              <nav
                aria-label="Primary"
                className="flex items-center gap-4 font-mono text-xs uppercase"
              >
                <Link to="/" className="hover:text-[#e4572e]">
                  Events
                </Link>
                {user && (
                  <Link to="/bookings" className="hover:text-[#e4572e]">
                    My Bookings
                  </Link>
                )}
                {user?.role === 'admin' && (
                  <Link to="/admin" className="hover:text-[#e4572e]">
                    Admin
                  </Link>
                )}
              </nav>
            </div>

            <div className="flex items-center gap-3 font-mono text-xs uppercase">
              {authLoading ? (
                <span className="text-[#5c554e]">Checking pass...</span>
              ) : user ? (
                <>
                  <span className="text-[#5c554e]">{user.name}</span>
                  <button
                    type="button"
                    onClick={handleSignOut}
                    className="cursor-pointer border border-[#181615] px-2.5 py-1 hover:bg-[#181615] hover:text-[#fdfbf7]"
                  >
                    Sign Out
                  </button>
                </>
              ) : (
                <>
                  <Link
                    to="/login"
                    className="border border-[#181615] px-2.5 py-1 hover:bg-[#181615] hover:text-[#fdfbf7]"
                  >
                    Sign In
                  </Link>
                  <Link
                    to="/register"
                    className="bg-[#e4572e] px-2.5 py-1 text-[#fdfbf7] hover:bg-[#c9441e]"
                  >
                    Register
                  </Link>
                </>
              )}
            </div>
          </div>
        </header>

        <main className="mx-auto max-w-5xl px-4 py-8">
          <Routes>
            <Route path="/" element={<EventsPage user={user} />} />
            <Route
              path="/bookings"
              element={<BookingsPage user={user} authLoading={authLoading} />}
            />
            <Route
              path="/admin"
              element={<AdminPage user={user} authLoading={authLoading} />}
            />
            <Route path="/login" element={<LoginPage onAuthenticated={setUser} />} />
            <Route path="/register" element={<RegisterPage onAuthenticated={setUser} />} />
          </Routes>
        </main>
      </div>
    </BrowserRouter>
  )
}
