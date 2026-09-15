import { expect, it } from 'vitest'
import { SessionCoordinator } from '../src/server/session-coordinator.js'

it('coordinates only generic runtime state through takeover and recovery', () => {
  const coordinator = new SessionCoordinator({
    sessionId: 'run-1', revision: 0, status: 'executing',
  } as never)

  expect(coordinator.snapshot()).toEqual({
    sessionId: 'run-1', revision: 0, status: 'executing',
  })
  expect(coordinator.takeover(3)).toEqual({
    sessionId: 'run-1', revision: 1, status: 'waiting_user',
  })
  expect(coordinator.takeover(3)).toBeNull()
  expect(coordinator.takeover(2)).toBeNull()
  expect(coordinator.resume()).toEqual({
    sessionId: 'run-1', revision: 2, status: 'executing',
  })
  expect(coordinator.finishResume()).toEqual({
    sessionId: 'run-1', revision: 3, status: 'waiting_user',
  })
})

it('does not expose form confirmation behavior', () => {
  const coordinator = new SessionCoordinator({
    sessionId: 'run-1', revision: 0, status: 'executing',
  } as never)

  expect('confirm' in coordinator).toBe(false)
  expect('registerConfirmation' in coordinator).toBe(false)
})

it('puts a paused collaboration into the existing resumable waiting state', () => {
  const coordinator = new SessionCoordinator({
    sessionId: 'run-1', revision: 0, status: 'executing',
  } as never)

  expect(coordinator.pause()).toEqual({
    sessionId: 'run-1', revision: 1, status: 'waiting_user',
  })
  expect(coordinator.resume()).toEqual({
    sessionId: 'run-1', revision: 2, status: 'executing',
  })
})
