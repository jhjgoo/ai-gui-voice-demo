import { useState } from 'react'
import './expense-form.css'

type Detail = { type: string; date: string; amount: string; description: string }

export function ExpenseForm() {
  const [detailOpen, setDetailOpen] = useState(false)
  const [details, setDetails] = useState<Detail[]>([])
  const [submitted, setSubmitted] = useState(false)
  const [detail, setDetail] = useState<Detail>({ type: '交通费', date: '', amount: '', description: '' })
  const saveDetail = () => {
    setDetails((current) => [...current, detail])
    setDetail({ type: '交通费', date: '', amount: '', description: '' })
    setDetailOpen(false)
  }

  return (
    <main className="expense-form">
      <h1>费用报销单</h1>
      <p>确认后的单据内容将在此填写。</p>
      <form onSubmit={(event) => { event.preventDefault(); setSubmitted(true) }}>
        <div className="expense-form__grid">
          <label>报销标题<input name="title" aria-label="报销标题" /></label>
          <label>法人实体<select name="legalEntity" aria-label="法人实体" defaultValue="每刻科技"><option>每刻科技</option><option>每刻中国</option></select></label>
          <label>费用承担部门<select name="department" aria-label="费用承担部门" defaultValue="华东销售部"><option>华东销售部</option><option>交付部</option><option>售前部</option></select></label>
          <label>项目<select name="project" aria-label="项目" defaultValue="客户 A 交付项目"><option>客户 A 交付项目</option><option>日常经营</option></select></label>
          <label>币种<select name="currency" aria-label="币种" defaultValue="人民币"><option>人民币</option><option>美元</option></select></label>
        </div>
        <section className="expense-form__details" aria-label="费用明细列表">
          <h2>费用明细</h2>
          <button type="button" onClick={() => setDetailOpen(true)}>添加费用明细</button>
          <ul>{details.map((item, index) => <li key={`${item.description}-${index}`}>{item.type} · {item.date} · {item.amount} · {item.description}</li>)}</ul>
        </section>
        <button type="submit">提交报销单</button>
        {submitted && <p>已提交报销单</p>}
      </form>
      {detailOpen && (
        <dialog className="expense-form__dialog" open aria-modal="true" aria-labelledby="expense-detail-title" role="dialog">
          <form onSubmit={(event) => { event.preventDefault(); saveDetail() }}>
            <h2 id="expense-detail-title">费用明细</h2>
            <label>类型<select aria-label="类型" value={detail.type} onChange={(event) => setDetail({ ...detail, type: event.target.value })}><option>交通费</option><option>餐饮费</option></select></label>
            <label>日期<input aria-label="日期" type="date" value={detail.date} onChange={(event) => setDetail({ ...detail, date: event.target.value })} /></label>
            <label>金额<input aria-label="金额" type="number" value={detail.amount} onChange={(event) => setDetail({ ...detail, amount: event.target.value })} /></label>
            <label>说明<input aria-label="说明" value={detail.description} onChange={(event) => setDetail({ ...detail, description: event.target.value })} /></label>
            <div className="expense-form__dialog-actions"><button type="button" onClick={() => setDetailOpen(false)}>取消</button><button type="submit">保存明细</button></div>
          </form>
        </dialog>
      )}
    </main>
  )
}
