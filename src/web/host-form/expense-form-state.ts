export type ExpenseDetail = {
  type: string
  date: string
  amount: string
  description: string
}

export type ExpenseFormState = {
  title: string
  legalEntity: string
  department: string
  project: string
  currency: string
  details: ExpenseDetail[]
  detailOpen: boolean
  saving: boolean
  submitted: boolean
  validationErrors: string[]
}

export type FixtureKind = 'baseline' | 'adversarial'

export const initialExpenseFormState: ExpenseFormState = {
  title: '',
  legalEntity: '每刻科技',
  department: '华东销售部',
  project: '客户 A 交付项目',
  currency: '人民币',
  details: [],
  detailOpen: false,
  saving: false,
  submitted: false,
  validationErrors: [],
}

export type ExpenseFormAction =
  | { type: 'set-field'; field: 'title' | 'legalEntity' | 'department' | 'project' | 'currency'; value: string }
  | { type: 'open-detail' }
  | { type: 'close-detail' }
  | { type: 'start-save' }
  | { type: 'save-detail'; detail: ExpenseDetail }
  | { type: 'submit' }

export const expenseFormReducer = (state: ExpenseFormState, action: ExpenseFormAction): ExpenseFormState => {
  switch (action.type) {
    case 'set-field': return { ...state, [action.field]: action.value }
    case 'open-detail': return { ...state, detailOpen: true }
    case 'close-detail': return { ...state, detailOpen: false, saving: false }
    case 'start-save': return { ...state, saving: true }
    case 'save-detail': return { ...state, details: [...state.details, action.detail], detailOpen: false, saving: false }
    case 'submit': return { ...state, submitted: true }
  }
}
