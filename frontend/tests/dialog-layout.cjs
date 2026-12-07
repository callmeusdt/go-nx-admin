let playwright
try {
  playwright = require('/root/playwright/node_modules/playwright')
} catch {
  playwright = require('playwright')
}
const { firefox } = playwright
const assert = require('node:assert/strict')

const base = process.env.NX_DIALOG_QA_URL || 'http://172.18.0.1:8001'
if (!/^http:\/\/(127\.0\.0\.1|172\.18\.0\.1):\d+$/.test(base)) throw Error('Local test fixture URL required')

async function rect(locator) {
  return locator.evaluate(el => {
    const r = el.getBoundingClientRect()
    return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, width: r.width, height: r.height }
  })
}

;(async () => {
  const browser = await firefox.launch({ headless: true })
  try {
    const context = await browser.newContext()
    const page = await context.newPage({ viewport: { width: 1280, height: 800 } })
    const pageErrors = []
    page.on('pageerror', err => pageErrors.push(err.message))

    await page.goto(`${base}/tests/dialog-layout.html`)
    await page.getByTestId('open-large').waitFor()

    // 1. Large tall + wide table dialog across multiple viewports
    for (const vp of [
      { width: 1280, height: 800 },
      { width: 1280, height: 560 },
      { width: 768, height: 1024 },
      { width: 390, height: 700 },
    ]) {
      await page.setViewportSize(vp)
      await page.getByTestId('open-large').click()
      const dlg = page.getByTestId('large-dialog')
      await dlg.waitFor()

      const header = dlg.locator('[data-dialog-header]')
      const body = page.getByTestId('large-body')
      const footer = dlg.locator('[data-dialog-footer]')
      const closeBtn = dlg.locator('[data-dialog-close]')
      const maxBtn = dlg.locator('[data-dialog-maximize]')

      // Shell itself must never scroll and must remain within viewport
      const shellState = await dlg.evaluate(el => {
        const cs = getComputedStyle(el)
        const r = el.getBoundingClientRect()
        return {
          overflowX: cs.overflowX,
          overflowY: cs.overflowY,
          scrollW: el.scrollWidth,
          clientW: el.clientWidth,
          scrollH: el.scrollHeight,
          clientH: el.clientHeight,
          top: r.top,
          bottom: r.bottom,
          left: r.left,
          right: r.right,
          vw: window.innerWidth,
          vh: window.innerHeight,
        }
      })
      assert.equal(shellState.overflowX, 'hidden', `shell overflowX at ${vp.width}x${vp.height}`)
      assert.equal(shellState.overflowY, 'hidden', `shell overflowY at ${vp.width}x${vp.height}`)
      assert.ok(shellState.top >= -1 && shellState.bottom <= shellState.vh + 1, `shell vertical bounds at ${vp.width}x${vp.height}: ${JSON.stringify(shellState)}`)
      assert.ok(shellState.left >= -1 && shellState.right <= shellState.vw + 1, `shell horizontal bounds at ${vp.width}x${vp.height}: ${JSON.stringify(shellState)}`)
      assert.ok(shellState.scrollW <= shellState.clientW + 1, `shell horizontal overflow at ${vp.width}x${vp.height}`)

      // Scroll body deeply vertically: header, close button, and footer must stay pinned
      const hBefore = await rect(header)
      const fBefore = await rect(footer)
      const cBefore = await rect(closeBtn)

      const scrolledY = await body.evaluate(el => {
        el.scrollTop = 1200
        return { scrollTop: el.scrollTop, scrollHeight: el.scrollHeight, clientHeight: el.clientHeight }
      })
      assert.ok(scrolledY.scrollTop > 200, `body should scroll vertically at ${vp.width}x${vp.height}`)

      const hAfterY = await rect(header)
      const fAfterY = await rect(footer)
      const cAfterY = await rect(closeBtn)
      assert.ok(Math.abs(hAfterY.top - hBefore.top) < 1, 'header moved during vertical scroll')
      assert.ok(Math.abs(fAfterY.bottom - fBefore.bottom) < 1, 'footer moved during vertical scroll')
      assert.ok(Math.abs(cAfterY.top - cBefore.top) < 1, 'close button moved during vertical scroll')

      // Wide table scrolls locally without scrolling body or header horizontally
      const tableWrap = dlg.locator('.large-wide-table')
      const tableScroll = await tableWrap.evaluate(el => {
        el.scrollLeft = 400
        return { scrollLeft: el.scrollLeft, scrollWidth: el.scrollWidth, clientWidth: el.clientWidth }
      })
      assert.ok(tableScroll.scrollLeft > 100, `wide table should scroll locally at ${vp.width}x${vp.height}`)
      const bodyScrollLeft = await body.evaluate(el => el.scrollLeft)
      assert.equal(bodyScrollLeft, 0, 'body must not scroll horizontally when wide table scrolls')
      const hAfterX = await rect(header)
      assert.ok(Math.abs(hAfterX.left - hBefore.left) < 1, 'header moved during table horizontal scroll')

      // Maximize -> fills full viewport; Restore -> returns to framed dialog
      const beforeMax = await rect(dlg)
      await maxBtn.click()
      assert.equal(await dlg.getAttribute('data-dialog-maximized'), 'true')
      const afterMax = await rect(dlg)
      assert.ok(Math.abs(afterMax.width - vp.width) <= 1, `maximized width ${afterMax.width} !== ${vp.width}`)
      assert.ok(Math.abs(afterMax.height - vp.height) <= 1, `maximized height ${afterMax.height} !== ${vp.height}`)

      await maxBtn.click()
      assert.equal(await dlg.getAttribute('data-dialog-maximized'), 'false')
      const afterRestore = await rect(dlg)
      assert.ok(Math.abs(afterRestore.width - beforeMax.width) <= 2, 'restored width mismatch')

      // Close via close button (confirms hit-testable after scrolling)
      await closeBtn.click()
      await dlg.waitFor({ state: 'detached' })
    }

    // Reset to desktop viewport for remaining scenarios
    await page.setViewportSize({ width: 1280, height: 800 })

    // 2. Legacy dialog compatibility (className="max-h-[90vh] overflow-y-auto" without DialogBody)
    await page.getByTestId('open-legacy').click()
    const legacy = page.getByTestId('legacy-dialog')
    await legacy.waitFor()
    const legacyOverflow = await legacy.evaluate(el => getComputedStyle(el).overflowY)
    assert.equal(legacyOverflow, 'hidden', 'legacy DialogContent shell must still enforce overflow-hidden')
    const legacyHeader = legacy.locator('[data-dialog-header]')
    const legacyBody = legacy.locator('[data-dialog-auto-body="true"]')
    const lhBefore = await rect(legacyHeader)
    const legacyScrollTop = await legacyBody.evaluate(el => {
      el.scrollTop = 900
      return el.scrollTop
    })
    assert.ok(legacyScrollTop > 200, 'legacy auto-body should scroll')
    const lhAfter = await rect(legacyHeader)
    assert.ok(Math.abs(lhAfter.top - lhBefore.top) < 1, 'legacy DialogHeader must stay pinned on scroll')
    await page.keyboard.press('Escape')
    await legacy.waitFor({ state: 'detached' })

    // 3. Dual-axis body scroll="both" keeps header & footer pinned in both axes
    await page.getByTestId('open-both').click()
    const bothDlg = page.getByTestId('both-dialog')
    await bothDlg.waitFor()
    const bothHeader = bothDlg.locator('[data-dialog-header]')
    const bothFooter = bothDlg.locator('[data-dialog-footer]')
    const bh0 = await rect(bothHeader)
    const bf0 = await rect(bothFooter)
    const bothScrolled = await page.getByTestId('both-body').evaluate(el => {
      el.scrollTop = 600
      el.scrollLeft = 600
      return { top: el.scrollTop, left: el.scrollLeft }
    })
    assert.ok(bothScrolled.top > 200 && bothScrolled.left > 200, 'scroll="both" must scroll in both axes')
    const bh1 = await rect(bothHeader)
    const bf1 = await rect(bothFooter)
    assert.ok(Math.abs(bh1.top - bh0.top) < 1 && Math.abs(bh1.left - bh0.left) < 1, 'header moved during dual-axis scroll')
    assert.ok(Math.abs(bf1.bottom - bf0.bottom) < 1 && Math.abs(bf1.left - bf0.left) < 1, 'footer moved during dual-axis scroll')
    await page.keyboard.press('Escape')
    await bothDlg.waitFor({ state: 'detached' })

    // 4. Split-pane view: scroll="none" padding="none", left & right panes scroll independently
    await page.getByTestId('open-split').click()
    const splitDlg = page.getByTestId('split-dialog')
    await splitDlg.waitFor()
    const splitHeader0 = await rect(splitDlg.locator('[data-dialog-header]'))
    const leftScroll = await page.getByTestId('split-left').evaluate(el => { el.scrollTop = 500; return el.scrollTop })
    const rightScroll = await page.getByTestId('split-right').evaluate(el => { el.scrollTop = 800; return el.scrollTop })
    assert.ok(leftScroll > 100 && rightScroll > 200, 'split panes should scroll independently')
    const splitHeader1 = await rect(splitDlg.locator('[data-dialog-header]'))
    assert.ok(Math.abs(splitHeader1.top - splitHeader0.top) < 1, 'split view header moved')
    await page.keyboard.press('Escape')
    await splitDlg.waitFor({ state: 'detached' })

    // 5. Drawer + maximize + nested Dialog + Select stacking + Escape peel
    await page.getByTestId('open-drawer').click()
    const drawer = page.getByTestId('large-drawer')
    await drawer.waitFor()
    const dRect = await rect(drawer)
    assert.ok(Math.abs(dRect.top) <= 1 && Math.abs(dRect.bottom - 800) <= 1, 'drawer must span full viewport height')
    assert.ok(dRect.width < 1280, 'lg drawer should be narrower than 1280px before maximize')

    // Scroll drawer body: header and footer remain pinned
    const dh0 = await rect(drawer.locator('[data-drawer-header]'))
    const df0 = await rect(drawer.locator('[data-drawer-footer]'))
    const dScrollTop = await page.getByTestId('drawer-body').evaluate(el => { el.scrollTop = 900; return el.scrollTop })
    assert.ok(dScrollTop > 200, 'drawer body must scroll')
    const dh1 = await rect(drawer.locator('[data-drawer-header]'))
    const df1 = await rect(drawer.locator('[data-drawer-footer]'))
    assert.ok(Math.abs(dh1.top - dh0.top) < 1 && Math.abs(df1.bottom - df0.bottom) < 1, 'drawer header/footer moved on scroll')

    // Maximize drawer -> full width, then restore
    const drawerMaxBtn = drawer.locator('[data-drawer-maximize]')
    await drawerMaxBtn.click()
    const dMaxRect = await rect(drawer)
    assert.ok(Math.abs(dMaxRect.width - 1280) <= 1, 'maximized drawer must fill viewport width')
    await drawerMaxBtn.click()

    // Scroll back to top to click nested dialog trigger
    await page.getByTestId('drawer-body').evaluate(el => { el.scrollTop = 0 })
    await page.getByTestId('drawer-open-dialog').click()
    const nested = page.getByTestId('nested-from-drawer')
    await nested.waitFor()
    assert.equal(await drawer.getAttribute('data-dialog-depth'), '1')
    assert.equal(await drawer.getAttribute('data-dialog-topmost'), 'false')
    assert.equal(await nested.getAttribute('data-dialog-depth'), '2')
    assert.equal(await nested.getAttribute('data-dialog-topmost'), 'true')

    const zDrawer = await drawer.evaluate(el => Number(getComputedStyle(el).zIndex))
    const zNested = await nested.evaluate(el => Number(getComputedStyle(el).zIndex))
    assert.ok(zNested > zDrawer, `nested dialog z (${zNested}) must exceed drawer z (${zDrawer})`)

    // Select inside nested dialog floats above nested dialog
    await page.locator('button[aria-label="Nested select"]').click()
    const listbox = page.locator('[role="listbox"]')
    await listbox.waitFor()
    const zSelect = await listbox.evaluate(el => {
      let cur = el
      while (cur && getComputedStyle(cur).zIndex === 'auto') cur = cur.parentElement
      return Number(getComputedStyle(cur).zIndex)
    })
    assert.ok(zSelect > zNested, `select z (${zSelect}) must exceed nested dialog z (${zNested})`)
    await page.getByRole('option', { name: 'Option B' }).click()
    assert.equal(await page.getByTestId('nested-choice').textContent(), 'opt-b')

    // Escape closes nested dialog first, then drawer
    await page.keyboard.press('Escape')
    await nested.waitFor({ state: 'detached' })
    assert.equal(await drawer.getAttribute('data-dialog-topmost'), 'true')
    await page.keyboard.press('Escape')
    await drawer.waitFor({ state: 'detached' })

    // 6. RTL + narrow mobile sanity check
    await page.setViewportSize({ width: 390, height: 700 })
    await page.getByTestId('toggle-rtl').click()
    await page.getByTestId('open-large').click()
    const rtlDlg = page.getByTestId('large-dialog')
    await rtlDlg.waitFor()
    const rtlDocOverflow = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)
    assert.equal(rtlDocOverflow, true, 'page must not overflow horizontally in RTL 390px')
    await page.keyboard.press('Escape')
    await rtlDlg.waitFor({ state: 'detached' })

    assert.deepEqual(pageErrors, [])
    process.stdout.write('dialog-layout viewports(1280/560/768/390) + maximize + legacy-compat + dual-axis + split-pane + drawer-stack + RTL=PASS\n')
  } finally {
    await browser.close()
  }
})().catch(error => {
  process.stderr.write(`${error.stack}\n`)
  process.exitCode = 1
})
