export function formatEventDate(iso: string): { date: string; time: string } {
  const parsed = new Date(iso)
  return {
    date: parsed.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    }),
    time: parsed.toLocaleTimeString('en-US', {
      hour: '2-digit',
      minute: '2-digit',
    }),
  }
}

export function formatMoney(raw: string): string {
  const numeric = Number(raw)
  return Number.isFinite(numeric) ? `$${numeric.toFixed(2)}` : `$${raw}`
}

export function toDateTimeLocal(iso: string): string {
  const d = new Date(iso)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}
