import { expect, test } from '@playwright/test'
import { visibleCompletionContract } from '../benchmark/p0-runtime-matrix.js'

test('P0 completion reads exact saved table rows and requires ready', async ({ page }) => {
  await page.setContent(`
    <input aria-label="报销标题" value="上海客户交流差旅报销">
    <select aria-label="法人实体"><option selected>每刻科技</option><option>每刻中国</option></select>
    <input aria-label="费用承担部门" value="华东销售部">
    <div class="ant-select">
      <div class="ant-select-content-has-value">客户 / 客户 A 交付项目<input role="combobox" aria-label="项目"></div>
    </div>
    <input aria-label="币种" value="人民币">
    <table>
      <tr><td>交通费</td><td>2026-08-12</td><td>268</td><td>高铁票</td></tr>
      <tr><td>餐饮费</td><td>2026-08-13</td><td>186</td><td>客户工作餐</td></tr>
    </table>
  `)
  expect((await visibleCompletionContract(page, true)).completed).toBe(true)
  expect((await visibleCompletionContract(page, false)).completed).toBe(false)
  await page.getByLabel('法人实体').selectOption('每刻中国')
  expect((await visibleCompletionContract(page, true)).checks.legalEntity).toBe(false)
  await page.getByLabel('法人实体').selectOption('每刻科技')
  await page.getByRole('cell', { name: '186', exact: true }).evaluate(cell => { cell.textContent = '268' })
  expect((await visibleCompletionContract(page, true)).checks.detailsVisible).toBe(false)
  await page.getByRole('cell', { name: '客户工作餐' }).evaluate(cell => { cell.parentElement?.remove() })
  expect((await visibleCompletionContract(page, true)).checks.detailsVisible).toBe(false)
})

test('P0 does not mistake a differently styled option for the current field value', async ({ page }) => {
  await page.setContent(`
    <input aria-label="项目" value="日常经营">
    <div><span style="font-weight: bold">客户 A 交付项目</span><span>日常经营</span></div>
  `)
  expect((await visibleCompletionContract(page, true)).checks.project).toBe(false)
})

test('P0 ignores combobox search input when the selected value differs', async ({ page }) => {
  await page.setContent(`
    <div class="ant-select">
      <div class="ant-select-content-has-value">客户 / 错误项目<input role="combobox" aria-label="项目" value="客户 A 交付项目"></div>
    </div>
  `)
  expect((await visibleCompletionContract(page, true)).checks.project).toBe(false)
})
