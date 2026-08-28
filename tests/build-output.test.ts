import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { expect, it } from 'vitest'

const afterBuild = process.env.VERIFY_BUILD_OUTPUT === '1' ? it : it.skip

afterBuild('retains the web entry and IIFE runtime bundle after build', () => {
  expect(existsSync('dist/index.html')).toBe(true)
  expect(existsSync('dist/runtime.html')).toBe(true)
  expect(existsSync('dist/ai-page-runtime.iife.js')).toBe(true)
  expect(readdirSync('dist/assets').some((file) => file.endsWith('.js')
    && /['"]\/ai-page-runtime\.iife\.js['"]/.test(readFileSync(`dist/assets/${file}`, 'utf8')))).toBe(true)
})

afterBuild('keeps the IIFE runtime free of M1 form-schema and demo business strings', () => {
  const runtime = readFileSync('dist/ai-page-runtime.iife.js', 'utf8')
  const demoAdapterId = 'maycur-adversarial-demo-adapter'
  const m1OnlyStrings = [
    demoAdapterId,
    'FormSession',
    'fieldCode',
    'adversarial',
    'expense_title',
    'expense_details',
    'maycur-demo',
    '客户 A 交付项目',
    'session.patch',
    '费用报销单',
    '报销标题',
    '法人实体',
    '费用承担部门',
    '费用明细',
    '添加费用明细',
    '保存明细',
    '提交报销单',
    '已提交报销单',
    '填写已确认的费用报销单',
    '正在填写报销单',
  ]

  for (const value of m1OnlyStrings) expect(runtime).not.toContain(value)

  const demoAssets = readdirSync('dist/assets')
    .filter((file) => file.startsWith('DemoPageAdapter-') && file.endsWith('.js'))
    .map((file) => readFileSync(`dist/assets/${file}`, 'utf8'))
  expect(demoAssets.some((asset) => asset.includes(demoAdapterId))).toBe(true)
})
