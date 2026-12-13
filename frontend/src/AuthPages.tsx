import { FormEvent, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ApiError, User, fetchMe, login, registerAccount } from './api'

interface AuthPageProps {
  onAuthenticated: (user: User) => void
}

export function LoginPage({ onAuthenticated }: AuthPageProps) {
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setError(null)
    setSubmitting(true)
    try {
      const auth = await login(email, password)
      const me = await fetchMe().catch(() => auth.user)
      onAuthenticated(me)
      navigate('/')
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to sign in right now.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <section className="mx-auto max-w-md border border-[#181615] bg-[#fdfbf7] p-6">
      <div className="border-b border-dashed border-[#c7bfb2] pb-4">
        <p className="font-mono text-xs uppercase tracking-widest text-[#5c554e]">
          Patron Pass
        </p>
        <h1 className="mt-1 font-display text-3xl font-bold uppercase tracking-tight">
          Sign In
        </h1>
      </div>

      <form onSubmit={handleSubmit} className="mt-5 space-y-4">
        {error && (
          <p
            role="alert"
            className="border border-[#e4572e] bg-[#fdf1ed] px-3 py-2 font-mono text-xs text-[#a63414]"
          >
            {error}
          </p>
        )}

        <div>
          <label htmlFor="login-email" className="block font-mono text-xs uppercase text-[#5c554e]">
            Email
          </label>
          <input
            id="login-email"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="mt-1 w-full border border-[#181615] bg-[#f6f2ea] px-3 py-2 text-sm focus:border-[#e4572e] focus:outline-none"
          />
        </div>

        <div>
          <label
            htmlFor="login-password"
            className="block font-mono text-xs uppercase text-[#5c554e]"
          >
            Password
          </label>
          <input
            id="login-password"
            type="password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="mt-1 w-full border border-[#181615] bg-[#f6f2ea] px-3 py-2 text-sm focus:border-[#e4572e] focus:outline-none"
          />
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="w-full cursor-pointer bg-[#e4572e] px-4 py-2.5 font-mono text-xs font-semibold uppercase tracking-wider text-[#fdfbf7] transition-colors hover:bg-[#c9441e] disabled:cursor-not-allowed disabled:opacity-50"
        >
          {submitting ? 'Signing in...' : 'Sign In'}
        </button>
      </form>

      <p className="mt-5 border-t border-dashed border-[#c7bfb2] pt-4 text-xs text-[#5c554e]">
        Need an account?{' '}
        <Link to="/register" className="font-mono font-semibold text-[#181615] underline">
          Create one
        </Link>
      </p>
    </section>
  )
}

export function RegisterPage({ onAuthenticated }: AuthPageProps) {
  const navigate = useNavigate()
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setError(null)
    setSubmitting(true)
    try {
      await registerAccount(name, email, password)
      const auth = await login(email, password)
      onAuthenticated(auth.user)
      navigate('/')
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to register right now.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <section className="mx-auto max-w-md border border-[#181615] bg-[#fdfbf7] p-6">
      <div className="border-b border-dashed border-[#c7bfb2] pb-4">
        <p className="font-mono text-xs uppercase tracking-widest text-[#5c554e]">
          New Registration
        </p>
        <h1 className="mt-1 font-display text-3xl font-bold uppercase tracking-tight">
          Create Account
        </h1>
      </div>

      <form onSubmit={handleSubmit} className="mt-5 space-y-4">
        {error && (
          <p
            role="alert"
            className="border border-[#e4572e] bg-[#fdf1ed] px-3 py-2 font-mono text-xs text-[#a63414]"
          >
            {error}
          </p>
        )}

        <div>
          <label
            htmlFor="register-name"
            className="block font-mono text-xs uppercase text-[#5c554e]"
          >
            Name
          </label>
          <input
            id="register-name"
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="mt-1 w-full border border-[#181615] bg-[#f6f2ea] px-3 py-2 text-sm focus:border-[#e4572e] focus:outline-none"
          />
        </div>

        <div>
          <label
            htmlFor="register-email"
            className="block font-mono text-xs uppercase text-[#5c554e]"
          >
            Email
          </label>
          <input
            id="register-email"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="mt-1 w-full border border-[#181615] bg-[#f6f2ea] px-3 py-2 text-sm focus:border-[#e4572e] focus:outline-none"
          />
        </div>

        <div>
          <label
            htmlFor="register-password"
            className="block font-mono text-xs uppercase text-[#5c554e]"
          >
            Password
          </label>
          <input
            id="register-password"
            type="password"
            required
            minLength={6}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="mt-1 w-full border border-[#181615] bg-[#f6f2ea] px-3 py-2 text-sm focus:border-[#e4572e] focus:outline-none"
          />
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="w-full cursor-pointer bg-[#e4572e] px-4 py-2.5 font-mono text-xs font-semibold uppercase tracking-wider text-[#fdfbf7] transition-colors hover:bg-[#c9441e] disabled:cursor-not-allowed disabled:opacity-50"
        >
          {submitting ? 'Creating account...' : 'Create Account'}
        </button>
      </form>

      <p className="mt-5 border-t border-dashed border-[#c7bfb2] pt-4 text-xs text-[#5c554e]">
        Already have an account?{' '}
        <Link to="/login" className="font-mono font-semibold text-[#181615] underline">
          Sign in
        </Link>
      </p>
    </section>
  )
}
