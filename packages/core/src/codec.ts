const BIGINT_KEY = '$bigint'
// Keys that look like the marker get one more $ so they aren't read back as a bigint.
const MARKER_LIKE = /^\$+bigint$/
const ESCAPED_MARKER = /^\$\$+bigint$/

export function encode(value: unknown): string {
  return JSON.stringify(value, (_key, item) => {
    if (typeof item === 'bigint') {
      return { [BIGINT_KEY]: item.toString() }
    }
    if (item instanceof Map || item instanceof Set) {
      throw new TypeError('Maps and Sets can not be encoded. Use objects or arrays')
    }
    return renameKeys(item, MARKER_LIKE, (key) => `$${key}`)
  })
}

export function decode<Value>(text: string): Value {
  return JSON.parse(text, (_key, item) => {
    if (isEncodedBigint(item)) {
      return BigInt(item[BIGINT_KEY])
    }
    return renameKeys(item, ESCAPED_MARKER, (key) => key.slice(1))
  }) as Value
}

function renameKeys(item: unknown, pattern: RegExp, rename: (key: string) => string): unknown {
  if (typeof item !== 'object' || item === null || Array.isArray(item)) {
    return item
  }
  if (!Object.keys(item).some((key) => pattern.test(key))) {
    return item
  }
  const entries = Object.entries(item).map(([key, entry]) => {
    return [pattern.test(key) ? rename(key) : key, entry]
  })
  return Object.fromEntries(entries)
}

export function stableEncode(value: unknown): string {
  return encode(sortKeys(value))
}

function isEncodedBigint(item: unknown): item is Record<typeof BIGINT_KEY, string> {
  return typeof item === 'object' && item !== null && BIGINT_KEY in item
}

function sortKeys(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(sortKeys)
  }
  if (typeof value !== 'object' || value === null) {
    return value
  }
  if (value instanceof Map || value instanceof Set) {
    return value
  }
  const entries = Object.entries(value).sort(([first], [second]) => compareCodeUnits(first, second))
  return Object.fromEntries(entries.map(([key, item]) => [key, sortKeys(item)]))
}

// Unlike localeCompare, this orders the same way on every machine.
function compareCodeUnits(first: string, second: string): number {
  if (first === second) {
    return 0
  }
  return first < second ? -1 : 1
}
