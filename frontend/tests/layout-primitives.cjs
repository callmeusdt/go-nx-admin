let playwright
try {
  playwright = require('/root/playwright/node_modules/playwright')
} catch {
  playwright = require('playwright')
}
const { firefox } = playwright
const assert = require('node:assert/strict')

const base = process.env.NX_PRIMITIVES_QA_URL || 'http://127.0.0.1:19514'
if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(base)) throw Error('Local test fixture URL required')

async function flushFrames(page) {
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
}

async function assertNoPageOverflow(page, label) {
  const metrics = await page.evaluate(() => ({
    innerWidth: window.innerWidth,
    docScroll: document.documentElement.scrollWidth,
    bodyScroll: document.body.scrollWidth,
  }))
  assert.ok(
    metrics.docScroll <= metrics.innerWidth + 1 && metrics.bodyScroll <= metrics.innerWidth + 1,
    `page must not overflow horizontally (${label}): ${JSON.stringify(metrics)}`,
  )
}

;(async () => {
  const browser = await firefox.launch({ headless: true })
  try {
    const context = await browser.newContext()
    const page = await context.newPage({ viewport: { width: 1280, height: 800 } })
    const pageErrors = []
    page.on('pageerror', err => pageErrors.push(err.message))

    await page.goto(`${base}/tests/layout-primitives.html`)
    await page.getByTestId('squeeze-btn').waitFor()

    // 1. Buttons must not squeeze into vertical text.
    const squeeze = await page.getByTestId('squeeze-btn').evaluate(el => {
      const cs = getComputedStyle(el)
      return {
        whiteSpace: cs.whiteSpace,
        flexShrink: cs.flexShrink,
        height: el.getBoundingClientRect().height,
      }
    })
    assert.equal(squeeze.whiteSpace, 'nowrap', 'button text must stay on one line')
    assert.equal(squeeze.flexShrink, '0', 'button must not shrink')
    assert.ok(squeeze.height <= 44, `button height must stay compact: ${squeeze.height}`)

    // 2. FilterBar presets and action group.
    const filterSection = page.getByTestId('filter-section')
    assert.equal(await filterSection.getByTestId('preset-today').isVisible(), true)
    const filterActions = filterSection.locator('form > div.shrink-0')
    assert.equal(await filterActions.count(), 1)
    assert.equal(
      await filterActions.evaluate(el => getComputedStyle(el).flexShrink),
      '0',
      'filter action group must not shrink',
    )

    // 3. Inline Switch keeps its label on a single line.
    const switchWhiteSpace = await page.getByTestId('switch-cell').locator('[role="switch"]').evaluate(el => {
      const sibling = el.nextElementSibling
      return sibling ? getComputedStyle(sibling).whiteSpace : ''
    })
    assert.equal(switchWhiteSpace, 'nowrap', 'Switch inline label must not wrap')

    // 4. SimpleTableHeadCell stays nowrap and start-aligned.
    const headCell = await page.getByTestId('simple-head-cell').evaluate(el => {
      const cs = getComputedStyle(el)
      return { whiteSpace: cs.whiteSpace, textAlign: cs.textAlign }
    })
    assert.equal(headCell.whiteSpace, 'nowrap', 'SimpleTableHeadCell must stay nowrap')
    assert.ok(['start', 'left'].includes(headCell.textAlign), `SimpleTableHeadCell must keep start alignment: ${headCell.textAlign}`)

    // 5. KeepAlive + two TabbedPage instances must not fight over URL state.
    const activePane = page.locator('[data-tab-pane][data-active="true"]')
    assert.equal(await activePane.count(), 1)
    assert.equal(await activePane.locator('h2').count(), 1, 'embedded PageHeader must not create a second h2')
    assert.equal(await activePane.locator('h2').first().textContent(), 'Workspace A')
    assert.equal(await activePane.getByRole('button', { name: 'Inner Action' }).isVisible(), true)

    await activePane.getByRole('tab', { name: 'a2' }).click()
    await activePane.getByTestId('a2-panel').waitFor({ state: 'visible' })

    await page.getByTestId('go-b').click()
    await activePane.getByRole('tab', { name: 'b1' }).waitFor({ state: 'visible' })
    await activePane.getByRole('tab', { name: 'b2' }).click()
    await activePane.getByTestId('b2-panel').waitFor({ state: 'visible' })
    await flushFrames(page)
    assert.equal(await activePane.getByRole('tab', { name: 'b2' }).getAttribute('data-state'), 'active')
    assert.equal(await activePane.getByTestId('b2-panel').isVisible(), true)
    assert.equal(await activePane.locator('h2').count(), 1)

    await page.getByTestId('go-a').click()
    await activePane.getByTestId('a2-panel').waitFor({ state: 'visible' })
    await flushFrames(page)
    assert.equal(await activePane.getByRole('tab', { name: 'a2' }).getAttribute('data-state'), 'active')
    assert.equal(await activePane.getByTestId('a1-panel').count(), 0)
    assert.equal(await activePane.locator('h2').count(), 1)
    assert.equal(await activePane.getByRole('button', { name: 'Inner Action' }).isVisible(), true)

    // 6. Single-tab page hides tablist; zero visible tabs shows the permission alert.
    const singleSection = page.getByTestId('single-tab-section')
    assert.equal(await singleSection.locator('[role="tablist"]').count(), 0)
    assert.equal(await singleSection.getByTestId('single-tab-content').isVisible(), true)
    const emptySection = page.getByTestId('empty-tab-section')
    assert.equal(await emptySection.getByRole('alert').count(), 1)
    assert.equal(await emptySection.getByRole('alert').isVisible(), true)

    // 7. RowActions keeps two inline actions plus a More actions menu.
    const rowSection = page.getByTestId('row-actions-section')
    assert.equal(await rowSection.locator('button').count(), 3)
    assert.equal(await rowSection.getByRole('button', { name: 'More actions' }).count(), 1)
    await rowSection.getByRole('button', { name: 'More actions' }).click()
    const menu = page.getByRole('menu')
    await menu.waitFor({ state: 'visible' })
    const items = menu.getByRole('menuitem')
    assert.equal(await items.count(), 2)
    assert.equal((await items.nth(0).textContent()).trim(), 'Archive')
    assert.equal((await items.nth(1).textContent()).trim(), 'Delete')
    assert.notEqual(await items.nth(1).getAttribute('data-disabled'), null, 'disabled action must set data-disabled')
    await items.nth(0).click()
    await menu.waitFor({ state: 'detached' })
    assert.equal(await page.getByTestId('last-action').textContent(), 'archive')

    // 8. DescriptionList empty value, long-token wrap and copy action.
    const descSection = page.getByTestId('desc-section')
    assert.equal(await descSection.getByText('—', { exact: true }).count(), 1)
    const longMetrics = await page.getByTestId('desc-long').evaluate(el => ({
      scrollWidth: el.scrollWidth,
      clientWidth: el.clientWidth,
    }))
    assert.ok(
      longMetrics.scrollWidth <= longMetrics.clientWidth + 1,
      `long description token must wrap inside its container: ${JSON.stringify(longMetrics)}`,
    )
    assert.equal(await descSection.getByRole('button', { name: 'Copy' }).count(), 1)
    assert.equal(await descSection.getByRole('button', { name: 'Copy' }).isVisible(), true)

    // 9. DataTable toolbarStart and toolbar are both visible.
    assert.equal(await page.getByTestId('dt-start').isVisible(), true)
    assert.equal(await page.getByTestId('dt-end').isVisible(), true)

    // 10. Stable date formatters.
    assert.equal(await page.getByTestId('date-dt').textContent(), '2026/12/20 08:30:22')
    assert.equal(await page.getByTestId('date-date').textContent(), '2026/12/20')
    assert.equal(await page.getByTestId('date-null').textContent(), '—')
    assert.equal(await page.getByTestId('date-invalid').textContent(), 'N/A')

    // 11. 390px LTR and RTL must not produce page-level horizontal overflow.
    await page.setViewportSize({ width: 390, height: 800 })
    await flushFrames(page)
    await assertNoPageOverflow(page, '390px LTR')
    await page.getByTestId('toggle-rtl').click()
    await flushFrames(page)
    assert.equal(await page.getByTestId('layout-root').getAttribute('dir'), 'rtl')
    await assertNoPageOverflow(page, '390px RTL')
    await page.getByTestId('toggle-rtl').click()

    assert.deepEqual(pageErrors, [])
    process.stdout.write('layout-primitives keepalive-tabs/row-actions/description-list/anti-squeeze/rtl=PASS\n')
  } finally {
    await browser.close()
  }
})().catch(error => {
  process.stderr.write(`${error.stack}\n`)
  process.exitCode = 1
})
