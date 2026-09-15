export type TravelItinerary = {
  id: string
  departure: string
  destination: string
  startsOn: string
  endsOn: string
}

export type TravelExpense = {
  id: string
  category: string
  originalAmount: number
  exchangeRate: number
  localAmount: number
  occurredOn: string
  itineraryId?: string
  description?: string
}

export type Allocation = { department: string; ratio: number }

export type TravelExpenseState = {
  title: string
  legalEntity: string
  department: string
  project: string
  currency: string
  itineraries: TravelItinerary[]
  expenses: TravelExpense[]
  paymentAccount: string
  linkedRequest: string
  loanOffset: number
  personalShare: number
  allocations: Allocation[]
  collaborationNote: string
}

export type TravelValidationIssue = { field: 'occurredOn' | 'allocations'; message: string }

const money = (amount: number) => Math.round((amount + Number.EPSILON) * 100) / 100

export const initialTravelExpenseState: TravelExpenseState = {
  title: '',
  legalEntity: '',
  department: '',
  project: '',
  currency: '',
  itineraries: [],
  expenses: [],
  paymentAccount: '',
  linkedRequest: '',
  loanOffset: 0,
  personalShare: 0,
  allocations: [],
  collaborationNote: '',
}

export type AddExpenseInput = Omit<TravelExpense, 'id' | 'localAmount'>
export type TravelTextField = 'title' | 'legalEntity' | 'department' | 'project' | 'currency' | 'paymentAccount' | 'linkedRequest' | 'collaborationNote'
export type TravelExpenseAction =
  | { type: 'add-expense'; expense: AddExpenseInput }
  | { type: 'set-field'; field: TravelTextField; value: string }
  | { type: 'set-itineraries'; itineraries: TravelItinerary[] }
  | { type: 'set-allocations'; allocations: Allocation[] }
  | { type: 'set-loan-offset'; amount: number }
  | { type: 'set-personal-share'; amount: number }

export const addExpense = (expense: AddExpenseInput): TravelExpenseAction => ({ type: 'add-expense', expense })
export const setTravelField = (field: TravelTextField, value: string): TravelExpenseAction => ({ type: 'set-field', field, value })
export const setItineraries = (itineraries: TravelItinerary[]): TravelExpenseAction => ({ type: 'set-itineraries', itineraries })
export const setAllocations = (allocations: Allocation[]): TravelExpenseAction => ({ type: 'set-allocations', allocations })

export const travelExpenseReducer = (state: TravelExpenseState, action: TravelExpenseAction): TravelExpenseState => {
  switch (action.type) {
    case 'add-expense': {
      const expense = { ...action.expense, id: `expense-${state.expenses.length + 1}`, localAmount: money(action.expense.originalAmount * action.expense.exchangeRate) }
      return { ...state, expenses: [...state.expenses, expense] }
    }
    case 'set-field': return { ...state, [action.field]: action.value }
    case 'set-itineraries': return { ...state, itineraries: action.itineraries }
    case 'set-allocations': return { ...state, allocations: action.allocations }
    case 'set-loan-offset': return { ...state, loanOffset: action.amount }
    case 'set-personal-share': return { ...state, personalShare: action.amount }
  }
}

export const travelSummary = (state: TravelExpenseState) => {
  const total = money(state.expenses.reduce((sum, expense) => sum + expense.localAmount, 0))
  return { total, enterprisePayable: Math.max(0, money(total - state.loanOffset - state.personalShare)) }
}

export const validateTravelExpense = (state: TravelExpenseState): TravelValidationIssue[] => {
  const issues: TravelValidationIssue[] = []
  for (const expense of state.expenses) {
    const itinerary = state.itineraries.find(({ id }) => id === expense.itineraryId)
    if (expense.itineraryId && (!itinerary || expense.occurredOn < itinerary.startsOn || expense.occurredOn > itinerary.endsOn)) {
      issues.push({ field: 'occurredOn', message: '费用日期不在关联行程区间内' })
    }
  }
  if (state.allocations.length > 0 && money(state.allocations.reduce((sum, allocation) => sum + allocation.ratio, 0)) !== 100) {
    issues.push({ field: 'allocations', message: '费用分摊比例应为 100%' })
  }
  return issues
}
