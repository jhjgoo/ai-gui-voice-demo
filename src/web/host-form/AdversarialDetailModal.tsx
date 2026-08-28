import { useState } from 'react'
import { createPortal } from 'react-dom'
import type { ExpenseDetail } from './expense-form-state.js'

const expenseTypes = ['交通费', '餐饮费']
const dates = ['2026-08-10', '2026-08-11', '2026-08-12', '2026-08-13', '2026-08-14', '2026-08-15', '2026-08-16']

const canonicalAmount = (value: string) => {
  const raw = value.replace(/[^\d.]/g, '')
  if (!raw) return ''
  const number = Number(raw)
  return Number.isFinite(number) ? String(number) : ''
}

const formattedAmount = (value: string) => value === '' ? '' : Number(value).toFixed(2)

export function AdversarialDetailModal({ onSave, onClose }: { onSave(detail: ExpenseDetail): void; onClose(): void }) {
  const [detail, setDetail] = useState<ExpenseDetail>({ type: '交通费', date: '', amount: '', description: '' })
  const [amountDisplay, setAmountDisplay] = useState('')
  const [saving, setSaving] = useState(false)

  const save = () => {
    setSaving(true)
    queueMicrotask(() => onSave(detail))
  }

  return createPortal(
    <div className="adversarial-detail-overlay" data-detail-overlay data-demo-fixture="adversarial" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <section className="adversarial-detail-modal" role="dialog" aria-modal="true" aria-label="费用明细">
        <h2>费用明细</h2>
        <div className="adversarial-detail-field">
          <span>类型</span>
          <div className="detail-type-cards">
            {expenseTypes.map((value) => <div data-detail-type-card className={detail.type === value ? 'is-selected' : ''} key={value} onClick={() => setDetail({ ...detail, type: value })}>{value}</div>)}
          </div>
        </div>
        <div className="adversarial-detail-field">
          <span>日期</span>
          <div role="grid" aria-label="日期">
            <div role="row">
              {dates.map((value) => <div role="gridcell" aria-label={value} aria-selected={detail.date === value} key={value} onClick={() => setDetail({ ...detail, date: value })}>{value.slice(-2)}</div>)}
            </div>
          </div>
        </div>
        <label className="adversarial-detail-field">金额
          <input aria-label="金额" inputMode="decimal" value={amountDisplay} onChange={(event) => { setAmountDisplay(event.target.value); setDetail({ ...detail, amount: canonicalAmount(event.target.value) }) }} onBlur={(event) => {
            const amount = canonicalAmount(event.currentTarget.value)
            setDetail((current) => ({ ...current, amount }))
            setAmountDisplay(formattedAmount(amount))
          }} />
        </label>
        <div className="adversarial-detail-field" data-demo-description-control>
          <span>说明</span>
          <div aria-label="说明" data-demo-description-input contentEditable suppressContentEditableWarning onInput={(event) => setDetail({ ...detail, description: event.currentTarget.textContent ?? '' })} />
        </div>
        <div className="expense-form__dialog-actions">
          <div className="adversarial-action" onClick={onClose}>取消</div>
          <div className="adversarial-action adversarial-action--primary" onClick={() => { if (!saving) save() }}>{saving ? '保存中…' : '保存明细'}</div>
        </div>
      </section>
    </div>,
    document.body,
  )
}
