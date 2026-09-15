import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'

it('does not retain the removed PageController runtime dependency', () => {
  expect(readFileSync('package.json', 'utf8')).not.toContain('@page-agent/page-controller')
  expect(readFileSync('package-lock.json', 'utf8')).not.toContain('@page-agent/page-controller')
})
