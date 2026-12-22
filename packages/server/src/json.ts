/** Amounts are bigints in game state. They travel as decimal strings so any language can read them. */
export function toJson(value: unknown): string {
  return JSON.stringify(value ?? null, (_key, item) =>
    typeof item === 'bigint' ? item.toString() : item,
  )
}

export function fromJson(text: string): unknown {
  return text === '' ? undefined : JSON.parse(text)
}
