import test from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { lintDirectory, lintSource } from '../scripts/layout-lint.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const pagesDir = path.resolve(here, '../src/pages')

const rulesOf = source => lintSource('fixture.tsx', source).map(item => item.rule)

test('base pages directory is lint clean', () => {
  const violations = lintDirectory(pagesDir)
  assert.deepEqual(violations, [])
})

test('valid dialog and data table patterns pass', () => {
  const source = `
    export function Valid({ hasActions, t }) {
      return (
        <>
          <DialogContent size="md">
            <DialogHeader><DialogTitle>Edit</DialogTitle></DialogHeader>
            <DialogBody>
              <Input />
            </DialogBody>
          </DialogContent>
          <DataTable
            stickyStart={2}
            stickyEnd={hasActions ? 1 : 0}
            columns={[{ key: 'actions', title: t('common.actions'), required: true }]}
            rows={[]}
            rowKey={row => row.id}
          />
        </>
      )
    }
  `
  assert.deepEqual(lintSource('valid.tsx', source), [])
})

test('dialog-shell-class catches shell overrides', () => {
  for (const className of ['overflow-y-auto', 'max-w-lg', 'p-6']) {
    const source = `<DialogContent size="md" className="${className}"><DialogBody /></DialogContent>`
    const rules = rulesOf(source)
    assert.ok(rules.includes('dialog-shell-class'), `${className} should trigger dialog-shell-class`)
  }
})

test('dialog-size-required catches missing size', () => {
  const rules = rulesOf('<DialogContent><DialogBody /></DialogContent>')
  assert.deepEqual(rules, ['dialog-size-required'])
})

test('dialog-body-required catches missing DialogBody', () => {
  const rules = rulesOf('<DialogContent size="md"><p>Body</p></DialogContent>')
  assert.deepEqual(rules, ['dialog-body-required'])
})

test('native controls, window.confirm and manual sticky are rejected', () => {
  assert.ok(rulesOf('<select><option /></select>').includes('native-select'))
  assert.ok(rulesOf('<input type="checkbox" />').includes('native-checkbox'))
  assert.ok(rulesOf("<button onClick={() => window.confirm('ok')} />").includes('window-confirm'))
  assert.ok(rulesOf("<div style={{ position: 'sticky', top: 0 }} />").includes('manual-sticky'))
  assert.ok(rulesOf('<div className="sticky top-0" />').includes('manual-sticky'))
})

test('datatable-actions-title rejects empty and verb titles', () => {
  assert.ok(rulesOf("const columns = [{ key: 'actions', title: '' }]").includes('datatable-actions-title'))
  assert.ok(rulesOf("const columns = [{ key: 'actions', title: t('users.open') }]").includes('datatable-actions-title'))
})

test('datatable-sticky-bounds rejects excessive sticky values and missing actions stickyEnd', () => {
  assert.ok(rulesOf('<DataTable stickyStart={3} rows={[]} />').includes('datatable-sticky-bounds'))
  assert.ok(rulesOf('<DataTable stickyEnd={2} rows={[]} />').includes('datatable-sticky-bounds'))
  const missingEnd = "<DataTable columns={[{ key: 'actions', title: t('common.actions') }]} rows={[]} />"
  assert.ok(rulesOf(missingEnd).includes('datatable-sticky-bounds'))
  const dynamicEnd = "<DataTable stickyEnd={hasActions ? 1 : 0} columns={[{ key: 'actions', title: t('common.actions') }]} rows={[]} />"
  assert.equal(rulesOf(dynamicEnd).includes('datatable-sticky-bounds'), false)
  // TypeScript generic JSX syntax must still be inspected.
  const genericExcess = '<DataTable<Menu & { depth: number }> stickyStart={3} rows={[]} />'
  assert.ok(rulesOf(genericExcess).includes('datatable-sticky-bounds'))
  const genericMissingEnd = "<DataTable<Record<string, unknown>> columns={[{ key: 'actions', title: t('common.actions') }]} rows={[]} />"
  assert.ok(rulesOf(genericMissingEnd).includes('datatable-sticky-bounds'))
})

test('disable-next-line comment skips matching rule', () => {
  const source = `// layout-lint-disable-next-line native-select
const control = <select><option /></select>`
  assert.deepEqual(lintSource('disabled.tsx', source), [])

  const bare = `// layout-lint-disable-next-line
const control = <select><option /></select>`
  assert.deepEqual(lintSource('disabled-bare.tsx', bare), [])
})
