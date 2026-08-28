import { useEffect, useReducer, useRef, useState } from 'react'
import './expense-form.css'
import {
  expenseFormReducer,
  initialExpenseFormState,
  type ExpenseDetail,
  type FixtureKind,
} from './expense-form-state.js'
import { AdversarialFields, currencyOptions, departmentOptions, legalEntityOptions, projectOptions } from './AdversarialFields.js'
import { AdversarialDetailModal } from './AdversarialDetailModal.js'

declare global {
  interface Window { __DEMO_ACCEPTANCE_STATE__?: typeof initialExpenseFormState }
}

export function ExpenseForm({ fixture = 'baseline', adapter = 'off' }: { fixture?: FixtureKind; adapter?: 'off' | 'demo' }) {
  const [state, dispatch] = useReducer(expenseFormReducer, initialExpenseFormState)
  const [detail, setDetail] = useState<ExpenseDetail>({ type: '交通费', date: '', amount: '', description: '' })
  const saveTimeoutRef = useRef<number | undefined>(undefined)
  const detailGenerationRef = useRef(0)
  useEffect(() => {
    window.__DEMO_ACCEPTANCE_STATE__ = structuredClone(state)
  }, [state])
  useEffect(() => () => {
    if (saveTimeoutRef.current !== undefined) window.clearTimeout(saveTimeoutRef.current)
  }, [])
  const clearPendingSave = () => {
    if (saveTimeoutRef.current !== undefined) window.clearTimeout(saveTimeoutRef.current)
    saveTimeoutRef.current = undefined
  }
  const openAdversarialDetail = () => {
    detailGenerationRef.current += 1
    clearPendingSave()
    dispatch({ type: 'open-detail' })
  }
  const cancelAdversarialDetail = () => {
    detailGenerationRef.current += 1
    clearPendingSave()
    dispatch({ type: 'close-detail' })
  }
  const saveDetail = () => {
    dispatch({ type: 'save-detail', detail })
    setDetail({ type: '交通费', date: '', amount: '', description: '' })
  }
  const saveAdversarialDetail = (savedDetail: ExpenseDetail) => {
    clearPendingSave()
    const generation = detailGenerationRef.current
    dispatch({ type: 'start-save' })
    saveTimeoutRef.current = window.setTimeout(() => {
      if (generation !== detailGenerationRef.current) return
      saveTimeoutRef.current = undefined
      dispatch({ type: 'save-detail', detail: savedDetail })
    }, 100)
  }

  return (
    <main className="expense-form" data-demo-fixture={fixture}>
      <h1>费用报销单</h1>
      <small className="expense-form__fixture-badge">{fixture} · adapter {adapter}</small>
      <p>确认后的单据内容将在此填写。</p>
      <form onSubmit={(event) => { event.preventDefault(); dispatch({ type: 'submit' }) }}>
        {fixture === 'adversarial' ? <AdversarialFields state={state} dispatch={dispatch} /> : <div className="expense-form__grid">
          <label>报销标题<input name="title" aria-label="报销标题" value={state.title} onChange={(event) => dispatch({ type: 'set-field', field: 'title', value: event.target.value })} /></label>
          <label>法人实体<select name="legalEntity" aria-label="法人实体" value={state.legalEntity} onChange={(event) => dispatch({ type: 'set-field', field: 'legalEntity', value: event.target.value })}>{legalEntityOptions.map((value) => <option key={value}>{value}</option>)}</select></label>
          <label>费用承担部门<select name="department" aria-label="费用承担部门" value={state.department} onChange={(event) => dispatch({ type: 'set-field', field: 'department', value: event.target.value })}>{departmentOptions.map((value) => <option key={value}>{value}</option>)}</select></label>
          <label>项目<select name="project" aria-label="项目" value={state.project} onChange={(event) => dispatch({ type: 'set-field', field: 'project', value: event.target.value })}>{projectOptions.map((value) => <option key={value}>{value}</option>)}</select></label>
          <label>币种<select name="currency" aria-label="币种" value={state.currency} onChange={(event) => dispatch({ type: 'set-field', field: 'currency', value: event.target.value })}>{currencyOptions.map((value) => <option key={value}>{value}</option>)}</select></label>
        </div>}
        <section className="expense-form__details" aria-label="费用明细列表">
          <h2>费用明细</h2>
          {fixture === 'adversarial'
            ? <div key={`add-detail-${state.details.length}`} className="add-detail-tile" onClick={openAdversarialDetail}>添加费用明细</div>
            : <button type="button" onClick={() => dispatch({ type: 'open-detail' })}>添加费用明细</button>}
          <ul>{state.details.map((item, index) => <li key={`${item.description}-${index}`}>{item.type} · {item.date} · {item.amount} · {item.description}</li>)}</ul>
        </section>
        <button type="submit">提交报销单</button>
        {state.submitted && <p>已提交报销单</p>}
      </form>
      {state.detailOpen && fixture === 'adversarial' && <AdversarialDetailModal saving={state.saving} onClose={cancelAdversarialDetail} onSave={saveAdversarialDetail} />}
      {state.detailOpen && fixture === 'baseline' && (
        <dialog className="expense-form__dialog" open aria-modal="true" aria-labelledby="expense-detail-title" role="dialog">
          <form onSubmit={(event) => { event.preventDefault(); saveDetail() }}>
            <h2 id="expense-detail-title">费用明细</h2>
            <label>类型<select aria-label="类型" value={detail.type} onChange={(event) => setDetail({ ...detail, type: event.target.value })}><option>交通费</option><option>餐饮费</option></select></label>
            <label>日期<input aria-label="日期" type="date" value={detail.date} onChange={(event) => setDetail({ ...detail, date: event.target.value })} /></label>
            <label>金额<input aria-label="金额" type="number" value={detail.amount} onChange={(event) => setDetail({ ...detail, amount: event.target.value })} /></label>
            <label>说明<input aria-label="说明" value={detail.description} onChange={(event) => setDetail({ ...detail, description: event.target.value })} /></label>
            <div className="expense-form__dialog-actions"><button type="button" onClick={() => dispatch({ type: 'close-detail' })}>取消</button><button type="button" onClick={saveDetail}>保存明细</button></div>
          </form>
        </dialog>
      )}
    </main>
  )
}
