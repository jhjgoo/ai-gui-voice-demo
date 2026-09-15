import type { FormSession } from './maycur-form-session.js'
import type { PageIntent } from './page-intent.js'
import type { TravelExpenseSession } from './travel-expense-session.js'

const valueFor = (fields: FormSession['fields'], fieldCode: string): string => {
  const value = fields.find((field) => field.fieldCode === fieldCode)?.value
  if (typeof value !== 'string' && typeof value !== 'number') throw new Error(`缺少“${fieldCode}”的确认值`)
  return String(value)
}

export function compileDemoTask(session: TravelExpenseSession): PageIntent[] {
  const details = session.subforms.find(({ subformCode }) => subformCode === 'expense_details')?.rows ?? []
  if (session.fields.length === 0 && details.length === 0) return []
  const intents: PageIntent[] = [
    { kind: 'set-field', label: '报销标题', value: valueFor(session.fields, 'expense_title') },
    { kind: 'choose', label: '法人实体', value: valueFor(session.fields, 'legal_entity') },
    { kind: 'choose', label: '费用承担部门', value: valueFor(session.fields, 'expense_department') },
    { kind: 'choose', label: '项目', value: valueFor(session.fields, 'project') },
    { kind: 'choose', label: '币种', value: valueFor(session.fields, 'currency') },
  ]
  if (session.travel) {
    for (const itinerary of session.travel.itineraries) {
      intents.push(
        { kind: 'activate', label: '行程信息' },
        { kind: 'activate', label: '添加行程' },
        { kind: 'set-field', label: '出发地', value: itinerary.departure },
        { kind: 'set-field', label: '目的地', value: itinerary.destination },
        { kind: 'set-field', label: '开始日期', value: itinerary.startsOn },
        { kind: 'activate', label: '保存行程' },
      )
    }
    intents.push(
      { kind: 'activate', label: '收款与关联' },
      { kind: 'choose', label: '收款账户', value: session.travel.paymentAccount },
      { kind: 'choose', label: '关联差旅申请', value: session.travel.linkedRequest },
    )
    if (session.travel.loanOffset !== undefined) intents.push({ kind: 'set-field', label: '借款冲销', value: String(session.travel.loanOffset) })
  }
  if (details.length > 0) intents.push({ kind: 'activate', label: '费用明细', optional: true })
  for (const [index, detail] of details.entries()) {
    const description = valueFor(detail.fields, 'description')
    const expenseType = valueFor(detail.fields, 'expense_type')
    const date = valueFor(detail.fields, 'expense_date')
    const amount = valueFor(detail.fields, 'amount')
    intents.push(
      { kind: 'activate', label: '添加费用明细' },
      { kind: 'choose', label: '类型', value: expenseType },
      { kind: 'set-field', label: '日期', value: date },
      { kind: 'set-field', label: '金额', value: amount },
      { kind: 'set-field', label: '说明', value: description },
      { kind: 'activate', label: '保存明细' },
    )
    if (index === details.length - 1) {
      intents.push({
        kind: 'wait-visible',
        label: `${expenseType} · ${date} · ${amount} · ${description}`,
        absentLabel: '保存明细',
        allOf: [expenseType, date, amount, description],
      })
    }
  }
  return intents
}
