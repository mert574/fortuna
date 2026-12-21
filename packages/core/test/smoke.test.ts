import { expect, test } from 'vitest'
import { name } from '../src/index.ts'

test('core package loads', () => {
  expect(name).toBe('fortuna')
})
