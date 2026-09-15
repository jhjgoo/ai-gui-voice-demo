import { describe, expect, test } from 'vitest'
import {
  addExpense,
  initialTravelExpenseState,
  setAllocations,
  setItineraries,
  setTravelField,
  travelExpenseReducer,
  travelSummary,
  validateTravelExpense,
} from '../src/web/host-form/travel-expense-state.js'

describe('travel expense state', () => {
  test('computes local expense and enterprise payable after loan offset', () => {
    const state = travelExpenseReducer(initialTravelExpenseState, addExpense({
      category: '交通费',
      originalAmount: 100,
      exchangeRate: 7.2,
      occurredOn: '2026-08-12',
      itineraryId: 'itinerary-shanghai-hangzhou',
    }))

    expect(state.expenses[0]).toMatchObject({ localAmount: 720 })
    expect(travelSummary({ ...state, loanOffset: 200, personalShare: 20 }).enterprisePayable).toBe(500)
    expect(travelSummary({ ...state, loanOffset: 800 }).enterprisePayable).toBe(0)
  })

  test('rounds half-cent conversion values as currency', () => {
    const state = travelExpenseReducer(initialTravelExpenseState, addExpense({
      category: '交通费', originalAmount: 1.005, exchangeRate: 1, occurredOn: '2026-08-12', itineraryId: 'itinerary-shanghai-hangzhou',
    }))

    expect(state.expenses[0]).toMatchObject({ localAmount: 1.01 })
  })

  test('reports an expense date outside the associated itinerary range', () => {
    const state = travelExpenseReducer(initialTravelExpenseState, addExpense({
      category: '交通费',
      originalAmount: 100,
      exchangeRate: 1,
      occurredOn: '2026-08-20',
      itineraryId: 'itinerary-shanghai-hangzhou',
    }))

    expect(validateTravelExpense(state)).toContainEqual(expect.objectContaining({ field: 'occurredOn' }))
  })

  test('reports an expense associated with a missing itinerary', () => {
    const state = travelExpenseReducer(initialTravelExpenseState, addExpense({
      category: '交通费', originalAmount: 100, exchangeRate: 1, occurredOn: '2026-08-12', itineraryId: 'missing-itinerary',
    }))

    expect(validateTravelExpense(state)).toContainEqual(expect.objectContaining({ field: 'occurredOn' }))
  })

  test('reports an allocation ratio that does not sum to one hundred percent', () => {
    expect(validateTravelExpense({
      ...initialTravelExpenseState,
      allocations: [{ department: '华东销售部', ratio: 80 }],
    })).toContainEqual(expect.objectContaining({ field: 'allocations' }))
  })

  test('updates the editable trip, payment, relation, allocation, and collaboration fields', () => {
    const state = travelExpenseReducer(travelExpenseReducer(travelExpenseReducer(travelExpenseReducer(
      initialTravelExpenseState,
      setItineraries([{ id: 'return', departure: '杭州', destination: '上海', startsOn: '2026-08-13', endsOn: '2026-08-13' }]),
    ), setTravelField('paymentAccount', '工商银行（5678）')), setTravelField('linkedRequest', '差旅申请：杭州客户交流')), setTravelField('collaborationNote', '请核验火车票'))
    const updated = travelExpenseReducer(state, setAllocations([{ department: '华东销售部', ratio: 100 }]))

    expect(updated).toMatchObject({
      paymentAccount: '工商银行（5678）', linkedRequest: '差旅申请：杭州客户交流', collaborationNote: '请核验火车票',
      itineraries: [{ id: 'return', departure: '杭州' }], allocations: [{ department: '华东销售部', ratio: 100 }],
    })
  })
})
