import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const DIALOG_SHELL_CLASS_RE = /(?:^|[\s"'`])(?:overflow-y-auto|overflow-auto|max-h-\[|max-w-[\w[\].-]+|p-[456])(?=$|[\s"'`])/
const DISABLE_RE = /layout-lint-disable-next-line(?:\s+([a-z0-9-]+))?/g

function scanOpeningTag(content, start, tagName) {
  const nameStart = start + 1
  if (content.slice(nameStart, nameStart + tagName.length) !== tagName) return null
  let attrStart = nameStart + tagName.length
  // Skip optional TypeScript generic type arguments like <DataTable<Menu & { depth: number }>>.
  if (content[attrStart] === '<') {
    let angleDepth = 0
    let quote = null
    let i = attrStart
    for (; i < content.length; i++) {
      const ch = content[i]
      if (quote) {
        if (ch === '\\') { i += 1; continue }
        if (ch === quote) quote = null
        continue
      }
      if (ch === '"' || ch === "'" || ch === '`') { quote = ch; continue }
      if (ch === '<') { angleDepth += 1; continue }
      if (ch === '>') {
        angleDepth -= 1
        if (angleDepth === 0) {
          attrStart = i + 1
          break
        }
      }
    }
    if (angleDepth !== 0) return null
  }
  let quote = null
  let braceDepth = 0
  for (let i = attrStart; i < content.length; i++) {
    const ch = content[i]
    if (quote) {
      if (ch === '\\') {
        i += 1
        continue
      }
      if (ch === quote) quote = null
      continue
    }
    if (ch === '"' || ch === "'" || ch === '`') {
      quote = ch
      continue
    }
    if (ch === '{') {
      braceDepth += 1
      continue
    }
    if (ch === '}') {
      if (braceDepth > 0) braceDepth -= 1
      continue
    }
    if (ch === '>' && braceDepth === 0) {
      const attrText = content.slice(attrStart, i)
      return {
        start,
        end: i + 1,
        attrStart,
        attrEnd: i,
        attrText,
        selfClosing: /\/\s*$/.test(attrText),
      }
    }
  }
  return null
}

function collectOpenings(content, tagName) {
  const re = new RegExp(`<${tagName}\\b`, 'g')
  const tags = []
  let match
  while ((match = re.exec(content))) {
    const tag = scanOpeningTag(content, match.index, tagName)
    if (tag) {
      tags.push(tag)
      re.lastIndex = tag.end
    } else {
      re.lastIndex = match.index + 1
    }
  }
  return tags
}

function makeLineAt(content) {
  const lineStarts = [0]
  for (let i = 0; i < content.length; i++) {
    if (content[i] === '\n') lineStarts.push(i + 1)
  }
  return offset => {
    let lo = 0
    let hi = lineStarts.length
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if (lineStarts[mid] <= offset) lo = mid + 1
      else hi = mid
    }
    return lo
  }
}

function hasDisableComment(lines, rule, line) {
  for (const candidate of [line - 1, line]) {
    if (candidate < 1 || candidate > lines.length) continue
    const text = lines[candidate - 1]
    DISABLE_RE.lastIndex = 0
    let match
    while ((match = DISABLE_RE.exec(text))) {
      if (!match[1] || match[1] === rule) return true
    }
  }
  return false
}

export function lintSource(filePath, content) {
  const lines = content.split(/\r?\n/)
  const lineAt = makeLineAt(content)
  const violations = []
  const seen = new Set()

  const report = (rule, offset, message) => {
    const line = lineAt(offset)
    if (hasDisableComment(lines, rule, line)) return
    const key = `${line}:${rule}:${message}`
    if (seen.has(key)) return
    seen.add(key)
    violations.push({ file: filePath, line, rule, message })
  }

  // DialogContent shell, size and body structure.
  const dialogContentTags = collectOpenings(content, 'DialogContent')
  const dialogPairs = new Map()
  {
    const openTags = dialogContentTags.filter(tag => !tag.selfClosing)
    const events = openTags.map(tag => ({ index: tag.start, type: 'open', tag }))
    const closeRe = /<\/DialogContent\s*>/g
    let match
    while ((match = closeRe.exec(content))) {
      events.push({ index: match.index, type: 'close', closeIndex: match.index })
    }
    events.sort((a, b) => a.index - b.index)
    const stack = []
    for (const event of events) {
      if (event.type === 'open') {
        stack.push(event.tag)
      } else {
        const tag = stack.pop()
        if (tag) dialogPairs.set(tag.start, event.closeIndex)
      }
    }
  }

  for (const tag of dialogContentTags) {
    const shellMatch = DIALOG_SHELL_CLASS_RE.exec(tag.attrText)
    if (shellMatch) {
      const offset = tag.attrStart + shellMatch.index + shellMatch[0].length - shellMatch[0].trimStart().length
      report(
        'dialog-shell-class',
        offset,
        'DialogContent must not override the three-section shell with overflow/max-h/max-w/padding classes; use the size prop and DialogBody',
      )
    }
    if (!/\bsize\s*=/.test(tag.attrText)) {
      report('dialog-size-required', tag.start, 'DialogContent requires an explicit size prop')
    }
    const closeIndex = dialogPairs.get(tag.start)
    if (closeIndex !== undefined) {
      const inner = content.slice(tag.end, closeIndex)
      if (!/<DialogBody\b/.test(inner)) {
        report('dialog-body-required', tag.start, 'DialogContent must contain an explicit DialogBody')
      }
    }
  }

  // Native controls and browser dialogs.
  {
    const re = /<select(?:\s|>)/g
    let match
    while ((match = re.exec(content))) {
      report('native-select', match.index, 'Use the shared Select component instead of a native <select>')
    }
  }
  {
    const re = /<input\b[^>]*\btype\s*=\s*["']checkbox["']/g
    let match
    while ((match = re.exec(content))) {
      report('native-checkbox', match.index, 'Use Checkbox or Switch instead of a native checkbox input')
    }
  }
  {
    const re = /\bwindow\.confirm\s*\(/g
    let match
    while ((match = re.exec(content))) {
      report('window-confirm', match.index, 'Use ConfirmDialog instead of window.confirm')
    }
  }

  // Hand-written sticky styles/classes.
  {
    const re = /position\s*:\s*['"]sticky['"]/g
    let match
    while ((match = re.exec(content))) {
      report('manual-sticky', match.index, 'Use DataTable stickyStart/stickyEnd or stickyHeader instead of manual sticky styles')
    }
  }
  {
    const re = /(?<![\w-])sticky\s+(?:left|right|top)-/g
    let match
    while ((match = re.exec(content))) {
      report('manual-sticky', match.index, 'Use DataTable stickyStart/stickyEnd instead of manual sticky utility classes')
    }
  }

  // Actions column title.
  {
    const keyRe = /key\s*:\s*['"]actions['"]/g
    const emptyTitleRe = /title\s*:\s*['"]\s*['"]/
    const verbTitleRe = /title\s*:\s*t\(\s*['"][^'"]*\.(?:open|view|query)['"]\s*\)/
    let match
    while ((match = keyRe.exec(content))) {
      const windowStart = Math.max(0, match.index - 200)
      const windowEnd = Math.min(content.length, match.index + match[0].length + 200)
      const windowText = content.slice(windowStart, windowEnd)
      for (const titleRe of [emptyTitleRe, verbTitleRe]) {
        const titleMatch = titleRe.exec(windowText)
        if (titleMatch) {
          report(
            'datatable-actions-title',
            windowStart + titleMatch.index,
            'Actions column title must be non-empty and must not repeat action verbs; use t("common.actions")',
          )
          break
        }
      }
    }
  }

  // DataTable sticky bounds and actions stickyEnd requirement.
  for (const tag of collectOpenings(content, 'DataTable')) {
    const startMatch = /stickyStart\s*=\s*\{\s*(\d+)\s*\}/.exec(tag.attrText)
    if (startMatch && Number(startMatch[1]) > 2) {
      report(
        'datatable-sticky-bounds',
        tag.attrStart + startMatch.index,
        'DataTable stickyStart must not exceed 2 columns',
      )
    }
    const endMatch = /stickyEnd\s*=\s*\{\s*(\d+)\s*\}/.exec(tag.attrText)
    if (endMatch && Number(endMatch[1]) > 1) {
      report(
        'datatable-sticky-bounds',
        tag.attrStart + endMatch.index,
        'DataTable stickyEnd must not exceed 1 column',
      )
    }
    if (/key\s*:\s*['"]actions['"]/.test(tag.attrText) && !/\bstickyEnd\s*=/.test(tag.attrText)) {
      report(
        'datatable-sticky-bounds',
        tag.start,
        'DataTable with an actions column must pass stickyEnd (for example stickyEnd={hasActions ? 1 : 0})',
      )
    }
  }

  return violations.sort((a, b) => a.line - b.line || a.rule.localeCompare(b.rule))
}

function collectFiles(dirPath) {
  const files = []
  const walk = dir => {
    const entries = fs.readdirSync(dir, { withFileTypes: true })
      .sort((a, b) => a.name.localeCompare(b.name))
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name)
      if (entry.isDirectory()) walk(fullPath)
      else if (entry.isFile() && /\.(?:tsx|jsx)$/.test(entry.name)) files.push(fullPath)
    }
  }
  walk(dirPath)
  return files
}

export function lintDirectory(dirPath) {
  const violations = []
  for (const file of collectFiles(dirPath)) {
    violations.push(...lintSource(file, fs.readFileSync(file, 'utf8')))
  }
  return violations
}

function isCliEntry() {
  if (!process.argv[1]) return false
  try {
    return path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
  } catch {
    return false
  }
}

if (isCliEntry()) {
  const target = path.resolve(process.cwd(), process.argv[2] ?? 'src/pages')
  if (!fs.existsSync(target) || !fs.statSync(target).isDirectory()) {
    process.stderr.write(`layout-lint: directory not found: ${target}\n`)
    process.exit(1)
  }
  const files = collectFiles(target)
  const violations = []
  for (const file of files) {
    violations.push(...lintSource(file, fs.readFileSync(file, 'utf8')))
  }
  if (violations.length === 0) {
    process.stdout.write(`layout-lint: PASS (${files.length} files checked)\n`)
  } else {
    for (const violation of violations) {
      process.stderr.write(`${violation.file}:${violation.line} [${violation.rule}] ${violation.message}\n`)
    }
    process.exit(1)
  }
}
