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
