import { useEffect, useMemo, useReducer, useState } from 'react'
import {
  Alert, Button, Card, Cascader, Collapse, ConfigProvider, DatePicker, Drawer, Dropdown, Form, Input, InputNumber,
  Mentions, Modal, Segmented, Select, Slider, Space, Statistic, Switch, Table, Tabs, TimePicker, Transfer, TreeSelect, Upload,
} from 'antd'
import type { TransferProps } from 'antd'
import dayjs from 'dayjs'
import {
  addExpense, initialTravelExpenseState, setAllocations, setItineraries, setTravelField, travelExpenseReducer, travelSummary, validateTravelExpense,
} from './travel-expense-state.js'

const departments = [{ title: '每刻科技', value: '每刻科技', children: [{ title: '华东销售部', value: '华东销售部' }, { title: '交付部', value: '交付部' }, { title: '售前部', value: '售前部' }] }]
const projects = [{ value: '客户', label: '客户', children: [{ value: '客户 A 交付项目', label: '客户 A 交付项目' }, { value: '客户拜访', label: '客户拜访' }] }, { value: '经营', label: '经营', children: [{ value: '日常经营', label: '日常经营' }] }]
const travellers: TransferProps['dataSource'] = [{ key: 'li', title: '李敏' }, { key: 'wang', title: '王睿' }, { key: 'zhou', title: '周明' }]

export function TravelExpenseForm() {
  const [state, dispatch] = useReducer(travelExpenseReducer, initialTravelExpenseState)
  const [itineraryOpen, setItineraryOpen] = useState(false)
  const [expenseOpen, setExpenseOpen] = useState(false)
  const [itinerary, setItinerary] = useState({ departure: '', destination: '', startsOn: '', endsOn: '', departureTime: '' })
  const [travellerKeys, setTravellerKeys] = useState<string[]>([])
  const [expense, setExpense] = useState<{ category: string; originalAmount?: number; exchangeRate?: number; occurredOn: string; itineraryId: string; description: string }>({ category: '', occurredOn: '', itineraryId: '', description: '' })
  const summary = travelSummary(state)
  const issues = validateTravelExpense(state)

  useEffect(() => { window.__DEMO_ACCEPTANCE_STATE__ = structuredClone(state) }, [state])

  const projectValue = useMemo(() => {
    if (!state.project) return undefined
    const group = projects.find((item) => item.children?.some((child) => child.value === state.project))
    return group ? [group.value, state.project] : undefined
  }, [state.project])
  const addItinerary = () => {
    dispatch(setItineraries([...state.itineraries, { id: `itinerary-${state.itineraries.length + 1}`, ...itinerary }]))
    setItineraryOpen(false)
  }

  return <ConfigProvider theme={{ token: { colorPrimary: '#1677ff', borderRadius: 8 } }}>
    <section className="travel-expense" aria-label="复杂差旅报销单">
      {issues.length > 0 && <Alert type="error" showIcon message="请处理单据校验问题" description={issues.map(({ message }) => message).join('；')} />}
      <Card title="差旅报销单" extra={<Statistic title="企业应付" value={summary.enterprisePayable} precision={2} prefix="¥" />}>
        <Form layout="vertical" component={false}>
          <div className="travel-expense__grid">
            <Form.Item label="报销标题" required><Input aria-label="报销标题" value={state.title} onChange={(event) => dispatch(setTravelField('title', event.target.value))} /></Form.Item>
            <Form.Item label="法人实体" required><Select aria-label="法人实体" value={state.legalEntity} options={['每刻科技', '每刻中国'].map((value) => ({ value }))} onChange={(value) => dispatch(setTravelField('legalEntity', value))} /></Form.Item>
            <Form.Item label="费用承担部门" required><TreeSelect aria-label="费用承担部门" treeData={departments} treeDefaultExpandAll value={state.department} onChange={(value) => dispatch(setTravelField('department', value))} /></Form.Item>
            <Form.Item label="项目" required><Cascader aria-label="项目" options={projects} value={projectValue} onChange={(value) => dispatch(setTravelField('project', String(value.at(-1) ?? '')))} /></Form.Item>
            <Form.Item label="币种"><Select aria-label="币种" virtual options={['人民币', '美元', '欧元', '日元'].map((value) => ({ value }))} value={state.currency} onChange={(value) => dispatch(setTravelField('currency', value))} /></Form.Item>
          </div>
        </Form>
        <Tabs items={[
          { key: 'itinerary', label: '行程信息', children: <Space direction="vertical" size="middle" className="travel-expense__tab"><Button type="primary" onClick={() => setItineraryOpen(true)}>添加行程</Button><Table size="small" pagination={false} rowKey="id" dataSource={state.itineraries} columns={[{ title: '出发地', dataIndex: 'departure' }, { title: '目的地', dataIndex: 'destination' }, { title: '开始日期', dataIndex: 'startsOn' }, { title: '结束日期', dataIndex: 'endsOn' }]} /></Space> },
          { key: 'expense', label: '费用明细', children: <Space direction="vertical" size="middle" className="travel-expense__tab"><Button type="primary" onClick={() => setExpenseOpen(true)}>添加费用明细</Button><Table size="small" pagination={false} rowKey="id" dataSource={state.expenses} columns={[{ title: '费用类型', dataIndex: 'category' }, { title: '发生日期', dataIndex: 'occurredOn' }, { title: '原币金额', dataIndex: 'originalAmount' }, { title: '本币金额', dataIndex: 'localAmount', render: (value) => `¥${value.toFixed(2)}` }, { title: '说明', dataIndex: 'description' }]} /></Space> },
          { key: 'payment', label: '收款与关联', children: <div className="travel-expense__tab travel-expense__grid"><Form.Item label="收款账户" required><Select aria-label="收款账户" value={state.paymentAccount} options={['招商银行（1234）', '工商银行（5678）'].map((value) => ({ value }))} onChange={(value) => dispatch(setTravelField('paymentAccount', value))} /></Form.Item><Form.Item label="关联差旅申请"><Select aria-label="关联差旅申请" value={state.linkedRequest} options={['差旅申请：上海客户交流', '差旅申请：杭州客户交流'].map((value) => ({ value }))} onChange={(value) => dispatch(setTravelField('linkedRequest', value))} /></Form.Item><Form.Item label="借款冲销"><InputNumber aria-label="借款冲销" min={0} value={state.loanOffset} onChange={(value) => dispatch({ type: 'set-loan-offset', amount: Number(value ?? 0) })} /></Form.Item><Form.Item label="个人承担"><InputNumber aria-label="个人承担" min={0} value={state.personalShare} onChange={(value) => dispatch({ type: 'set-personal-share', amount: Number(value ?? 0) })} /></Form.Item><Form.Item label="同行人"><Transfer dataSource={travellers} targetKeys={travellerKeys} onChange={(keys) => setTravellerKeys(keys.map(String))} render={(item) => item.title ?? ''} /></Form.Item></div> },
        ]} />
        <Collapse items={[{ key: 'advanced', label: '审批与协作设置', children: <Space direction="vertical" className="travel-expense__tab"><Alert type="info" showIcon message="票据上传保留人工入口，脚本仅通过通用 DOM 动作操作页面。" /><Space wrap><Segmented options={['标准报销', '紧急报销']} /><Switch checkedChildren="自动分摊" unCheckedChildren="手动分摊" defaultChecked /><Dropdown menu={{ items: [{ key: 'template', label: '保存为模板' }, { key: 'copy', label: '复制单据链接' }] }}><Button>更多操作</Button></Dropdown></Space><Form.Item label="分摊比例"><Slider range defaultValue={[0, 100]} /><InputNumber value={state.allocations[0]?.ratio ?? 100} min={0} max={100} onChange={(ratio) => dispatch(setAllocations([{ department: state.department, ratio: Number(ratio ?? 0) }]))} /></Form.Item><Form.Item label="协作备注"><Mentions aria-label="协作备注" value={state.collaborationNote} onChange={(value) => dispatch(setTravelField('collaborationNote', value))} options={[{ value: '财务' }, { value: '审批人' }]} /></Form.Item></Space> }]} />
      </Card>
      <Drawer title="编辑行程" open={itineraryOpen} onClose={() => setItineraryOpen(false)} extra={<Button type="primary" onClick={addItinerary}>保存行程</Button>}><Form layout="vertical"><Form.Item label="出发地" required><Input aria-label="出发地" value={itinerary.departure} onChange={(event) => setItinerary({ ...itinerary, departure: event.target.value })} /></Form.Item><Form.Item label="目的地" required><Input aria-label="目的地" value={itinerary.destination} onChange={(event) => setItinerary({ ...itinerary, destination: event.target.value })} /></Form.Item><Form.Item label="开始日期" required><DatePicker aria-label="开始日期" value={itinerary.startsOn ? dayjs(itinerary.startsOn) : undefined} onChange={(date) => setItinerary({ ...itinerary, startsOn: date?.format('YYYY-MM-DD') ?? '' })} /></Form.Item><Form.Item label="出发时间"><TimePicker aria-label="出发时间" value={itinerary.departureTime ? dayjs(`2026-08-13T${itinerary.departureTime}`) : undefined} onChange={(time) => setItinerary({ ...itinerary, departureTime: time?.format('HH:mm') ?? '' })} /></Form.Item></Form></Drawer>
      <Modal title="费用明细" open={expenseOpen} onCancel={() => setExpenseOpen(false)} onOk={() => { dispatch(addExpense({ ...expense, originalAmount: Number(expense.originalAmount ?? 0), exchangeRate: Number(expense.exchangeRate ?? 0) })); setExpenseOpen(false) }} okText="保存明细"><Form layout="vertical"><Form.Item label="类型" required><Select aria-label="类型" value={expense.category || undefined} options={['交通费', '住宿费', '餐饮费'].map((value) => ({ value }))} onChange={(category) => setExpense({ ...expense, category })} /></Form.Item><Form.Item label="日期" required><DatePicker aria-label="日期" value={expense.occurredOn ? dayjs(expense.occurredOn) : undefined} onChange={(date) => setExpense({ ...expense, occurredOn: date?.format('YYYY-MM-DD') ?? '' })} /></Form.Item><Form.Item label="金额" required><InputNumber aria-label="金额" min={0} value={expense.originalAmount} onChange={(originalAmount) => setExpense({ ...expense, originalAmount: originalAmount ?? undefined })} /></Form.Item><Form.Item label="说明"><Input aria-label="说明" value={expense.description} onChange={(event) => setExpense({ ...expense, description: event.target.value })} /></Form.Item><Form.Item label="汇率"><InputNumber min={0} value={expense.exchangeRate} onChange={(exchangeRate) => setExpense({ ...expense, exchangeRate: exchangeRate ?? undefined })} /></Form.Item><Form.Item label="关联行程"><Select value={expense.itineraryId || undefined} options={state.itineraries.map((item) => ({ value: item.id, label: `${item.departure} → ${item.destination}` }))} onChange={(itineraryId) => setExpense({ ...expense, itineraryId })} /></Form.Item><Form.Item label="票据附件"><Upload beforeUpload={() => false}><Button>选择票据</Button></Upload></Form.Item></Form></Modal>
    </section>
  </ConfigProvider>
}
