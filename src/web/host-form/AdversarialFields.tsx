import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import type { ExpenseFormAction, ExpenseFormState } from './expense-form-state.js'
import './adversarial-controls.css'

export const legalEntityOptions = ['每刻科技', '每刻中国']
export const departmentOptions = ['华东销售部', '交付部', '售前部']
export const projectOptions = [
  '客户 A 交付项目', '日常经营', '客户 B 实施项目', '客户 C 售前项目', '华东渠道建设',
  '产品体验优化', '财务共享升级', '销售效能提升', '海外业务拓展', '内部培训计划',
]
export const currencyOptions = ['人民币', '美元']

type Props = { state: ExpenseFormState; dispatch: React.Dispatch<ExpenseFormAction> }

export function AdversarialFields({ state, dispatch }: Props) {
  const [entityOpen, setEntityOpen] = useState(false)
  const [projectOpen, setProjectOpen] = useState(false)
  const [projectQuery, setProjectQuery] = useState(state.project)
  const [projectLoading, setProjectLoading] = useState(false)
  const [projectOffset, setProjectOffset] = useState(0)

  useEffect(() => {
    if (!projectOpen) return
    setProjectLoading(true)
    const timer = window.setTimeout(() => setProjectLoading(false), 80)
    return () => window.clearTimeout(timer)
  }, [projectOpen, projectQuery])

  const orderedProjects = useMemo(() => {
    const query = projectQuery.trim().toLocaleLowerCase()
    if (!query) return projectOptions
    return [...projectOptions].sort((left, right) => Number(!left.toLocaleLowerCase().includes(query)) - Number(!right.toLocaleLowerCase().includes(query)))
  }, [projectQuery])
  const projectWindow = orderedProjects.slice(projectOffset, projectOffset + 8)

  return (
    <div className="expense-form__grid adversarial-fields">
      <label>报销标题<input aria-label="报销标题" value={state.title} onChange={(event) => dispatch({ type: 'set-field', field: 'title', value: event.target.value })} /></label>

      <div className="adversarial-control" data-demo-control="legal-entity">
        <span>法人实体</span>
        <div role="combobox" aria-label="法人实体" aria-expanded={entityOpen} className="adversarial-trigger" onClick={() => setEntityOpen((open) => !open)}>{state.legalEntity}</div>
        {entityOpen && createPortal(
          <div role="listbox" aria-label="法人实体候选" className="adversarial-portal-list">
            {legalEntityOptions.map((value) => <div role="option" aria-selected={state.legalEntity === value} key={value} onClick={() => { dispatch({ type: 'set-field', field: 'legalEntity', value }); setEntityOpen(false) }}>{value}</div>)}
          </div>, document.body,
        )}
      </div>

      <div className="adversarial-control" data-demo-control="department">
        <span>费用承担部门</span>
        <div role="tree" aria-label="费用承担部门">
          {departmentOptions.map((value) => <div role="treeitem" aria-selected={state.department === value} key={value} onClick={() => dispatch({ type: 'set-field', field: 'department', value })}>{value}</div>)}
        </div>
      </div>

      <div className="adversarial-control" data-demo-control="project">
        <label>项目<input aria-label="项目" value={projectQuery} onFocus={() => setProjectOpen(true)} onChange={(event) => { setProjectQuery(event.target.value); setProjectOffset(0); setProjectOpen(true) }} /></label>
        {projectOpen && <div className="project-search-popover">
          {projectLoading && <span>正在搜索项目…</span>}
          <div data-project-virtual-list onScroll={(event) => {
            const target = event.currentTarget
            if (target.scrollTop > 20) setProjectOffset(2)
            else setProjectOffset(0)
          }}>
            {projectWindow.map((value) => <div key={value} onClick={() => { dispatch({ type: 'set-field', field: 'project', value }); setProjectQuery(value); setProjectOpen(false) }}>{value}</div>)}
          </div>
        </div>}
      </div>

      <div className="adversarial-control" data-demo-control="currency">
        <span>币种</span>
        <div className="currency-cards">
          {currencyOptions.map((value) => <div className={state.currency === value ? 'is-selected' : ''} key={value} onClick={() => dispatch({ type: 'set-field', field: 'currency', value })}>{value}</div>)}
        </div>
      </div>
    </div>
  )
}
