import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
export function checkDocs(root = projectRoot) {
  const files = ['README.md', 'CONTEXT.md', 'AGENTS.md', 'LESSONS.md', 'testing/TCO.md',
    '.test-privateer/project.md', 'openspec/README.md', 'openspec/project-context.md', 'openspec/roadmap.md']
  const errors = []
  const changesRoot = resolve(root, 'openspec/changes')
  const changes = readdirSync(changesRoot, { withFileTypes: true })
    .filter(entry => entry.isDirectory() && entry.name !== 'archive')
    .map(entry => entry.name)
  const entry = readFileSync(resolve(root, 'openspec/README.md'), 'utf8')
  for (const change of changes) {
    if (!entry.includes(`changes/${change}/proposal.md`)) errors.push(`openspec/README.md: missing active change ${change}`)
  }
  for (const match of entry.matchAll(/\]\(changes\/([^/]+)\/proposal\.md\)/g)) {
    if (!changes.includes(match[1])) errors.push(`openspec/README.md: stale active change ${match[1]}`)
  }
  for (const name of files) {
    const path = resolve(root, name)
    if (!existsSync(path)) { errors.push(`Missing current entry: ${name}`); continue }
    const text = readFileSync(path, 'utf8').replace(/```[\s\S]*?```/g, '')
    for (const match of text.matchAll(/\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)) {
      const target = decodeURIComponent(match[1].replace(/^<|>$/g, '')).split('#')[0]
      if (!target || /^(?:[a-z][a-z\d+.-]*:|\/)/i.test(target)) continue
      const destination = resolve(dirname(path), target)
      if (!existsSync(destination)) errors.push(`${name}: broken link ${target}`)
    }
    for (const match of text.matchAll(/`(openspec\/changes\/[^`]+)`/g)) {
      const target = match[1].split('#')[0]
      if (/[*<>{}|\s]/.test(target)) continue
      if (!existsSync(resolve(root, target))) errors.push(`${name}: missing change path ${target}`)
    }
  }
  const profile = resolve(root, '.test-privateer/project.md')
  if (existsSync(profile)) {
    const commit = readFileSync(profile, 'utf8').match(/依据版本或来源快照：[^\n]*?Git commit `([a-f0-9]{40})`/)?.[1]
    if (commit && spawnSync('git', ['cat-file', '-e', `${commit}^{commit}`], { cwd: root, stdio: 'ignore' }).status !== 0) {
      errors.push(`.test-privateer/project.md: unavailable source commit ${commit}`)
    }
  }
  return { checked: files.length, activeChanges: changes, errors }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const result = checkDocs()
  console.log(JSON.stringify(result, null, 2))
  process.exitCode = result.errors.length ? 1 : 0
}
