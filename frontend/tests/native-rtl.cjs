let playwright
try {
  playwright = require('/root/playwright/node_modules/playwright')
} catch {
  playwright = require('playwright')
}
const { firefox } = playwright
const assert = require('node:assert/strict')

const base = process.env.NX_RTL_QA_URL || 'http://127.0.0.1:19514'
if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(base)) throw Error('Local test fixture URL required')

async function assertViewportClean(page, label) {
  const m = await page.evaluate(() => {
    const pane = document.querySelector('[data-tab-pane][data-active="true"]')
    const buttons = pane ? Array.from(pane.querySelectorAll('button')).filter(b => b.offsetParent !== null) : []
    const tallButtons = buttons
      .map(b => ({ text: (b.textContent || '').trim(), h: Math.round(b.getBoundingClientRect().height) }))
      .filter(b => b.text && b.h > 48)
    return {
      vw: window.innerWidth,
      docScrollW: document.documentElement.scrollWidth,
      docScrollH: document.documentElement.scrollHeight,
      vh: window.innerHeight,
      tallButtons,
    }
  })
  assert.ok(m.docScrollW <= m.vw + 1, `horizontal overflow on ${label}: ${JSON.stringify(m)}`)
  assert.ok(m.docScrollH <= m.vh + 1, `outer vertical overflow on ${label}: ${JSON.stringify(m)}`)
  assert.deepEqual(m.tallButtons, [], `squeezed vertical buttons on ${label}: ${JSON.stringify(m.tallButtons)}`)
}

;(async () => {
  const browser = await firefox.launch({ headless: true })
  try {
    const context = await browser.newContext()
    const page = await context.newPage({ viewport: { width: 1280, height: 800 } })
    const pageErrors = []
    page.on('pageerror', err => pageErrors.push(err.message))

    await page.goto(`${base}/tests/native-rtl.html`)
    await page.getByTestId('dir-state').waitFor()

    // 1. Auto-detected RTL from ur-PK via public I18nProvider.
    const initHtml = await page.evaluate(() => ({ lang: document.documentElement.lang, dir: document.documentElement.dir }))
    assert.deepEqual(initHtml, { lang: 'ur-PK', dir: 'rtl' })
    assert.equal(await page.getByTestId('dir-state').textContent(), 'ur-PK:rtl')

    // 2. Check R1 (/users), R2 (/roles), R3 (/menus), R4 (/apis) across 1280 / 768 / 390 viewports in RTL.
    const viewports = [
      { width: 1280, height: 800 },
      { width: 768, height: 1024 },
      { width: 390, height: 700 },
    ]
    for (const vp of viewports) {
      await page.setViewportSize(vp)
      for (const nav of ['nav-users', 'nav-roles', 'nav-menus', 'nav-apis']) {
        await page.getByTestId(nav).click()
        const pane = page.locator('[data-tab-pane][data-active="true"]')
        await pane.locator('table tbody tr').first().waitFor({ state: 'visible' })
        await assertViewportClean(page, `${nav}@${vp.width}x${vp.height}-rtl`)
      }
    }

    // 3. R1 /users specific RTL checks: stickyEnd pins to physical LEFT in RTL, IP whitelist button sits on physical LEFT end of input.
    await page.setViewportSize({ width: 390, height: 700 })
    await page.getByTestId('nav-users').click()
    let pane = page.locator('[data-tab-pane][data-active="true"]')
    await pane.locator('tbody tr').first().waitFor({ state: 'visible' })
    const stickyEndStyle = await pane.locator('thead th').last().evaluate(el => ({
      position: getComputedStyle(el).position,
      left: getComputedStyle(el).left,
      inlineEnd: el.style.insetInlineEnd,
    }))
    assert.equal(stickyEndStyle.position, 'sticky')
    assert.equal(stickyEndStyle.inlineEnd, '0px', `stickyEnd must use insetInlineEnd in RTL: ${JSON.stringify(stickyEndStyle)}`)
    assert.equal(stickyEndStyle.left, '0px', `stickyEnd must pin to left edge in RTL: ${JSON.stringify(stickyEndStyle)}`)

    // Open IP whitelist dialog and verify current-IP button sits on the left (logical end) of the input.
    await pane.getByRole('button', { name: 'IP وائٹ لسٹ' }).click()
    const wlDialog = page.getByRole('dialog')
    await wlDialog.waitFor({ state: 'visible' })
    const ipBtnPos = await wlDialog.evaluate(el => {
      const input = el.querySelector('input[placeholder="IP یا CIDR درج کریں"]')
      const btn = el.querySelector('button[aria-label="موجودہ IP استعمال کریں"]')
      const ir = input.getBoundingClientRect()
      const br = btn.getBoundingClientRect()
      return { btnLeftOffset: br.left - ir.left, btnRightOffset: ir.right - br.right }
    })
    assert.ok(ipBtnPos.btnLeftOffset < ipBtnPos.btnRightOffset, `RTL end-2 button must sit near left edge of input: ${JSON.stringify(ipBtnPos)}`)
    await page.keyboard.press('Escape')
    await wlDialog.waitFor({ state: 'detached' })

    // 4. R2 /roles RTL checks: menu grant tree uses logical paddingInlineStart (paddingRight in RTL) and permissions dialog stays within bounds.
    await page.setViewportSize({ width: 768, height: 900 })
    await page.getByTestId('nav-roles').click()
    pane = page.locator('[data-tab-pane][data-active="true"]')
    await pane.getByRole('button', { name: 'مینو اختیارات' }).last().click()
    const menuDlg = page.getByRole('dialog')
    await menuDlg.waitFor({ state: 'visible' })
    const childMenuPad = await menuDlg.locator('label').nth(1).evaluate(el => ({
      paddingRight: parseFloat(getComputedStyle(el).paddingRight),
      paddingLeft: parseFloat(getComputedStyle(el).paddingLeft),
    }))
    assert.ok(childMenuPad.paddingRight > childMenuPad.paddingLeft, `RTL nested menu grant must indent from right: ${JSON.stringify(childMenuPad)}`)
    await page.keyboard.press('Escape')
    await menuDlg.waitFor({ state: 'detached' })

    await pane.getByRole('button', { name: 'اجازت نامے' }).last().click()
    const permDlg = page.getByRole('dialog')
    await permDlg.waitFor({ state: 'visible' })
    const permBox = await permDlg.evaluate(el => ({ scrollW: el.scrollWidth, clientW: el.clientWidth }))
    assert.ok(permBox.scrollW <= permBox.clientW + 1, `permissions dialog overflowed in RTL: ${JSON.stringify(permBox)}`)
    await page.keyboard.press('Escape')
    await permDlg.waitFor({ state: 'detached' })

    // 5. R3 /menus RTL checks: child menu row indents via paddingInlineStart (paddingRight in RTL) & path is isolated dir="ltr".
    await page.getByTestId('nav-menus').click()
    pane = page.locator('[data-tab-pane][data-active="true"]')
    const childIndent = await pane.locator('tbody tr').nth(1).locator('td').first().locator('span').first().evaluate(el => ({
      paddingRight: parseFloat(getComputedStyle(el).paddingRight),
      paddingLeft: parseFloat(getComputedStyle(el).paddingLeft),
    }))
    assert.ok(childIndent.paddingRight >= 24 && childIndent.paddingLeft === 0, `RTL menu tree child must indent from right: ${JSON.stringify(childIndent)}`)
    assert.equal(await pane.locator('tbody tr').nth(1).locator('bdi[dir="ltr"]', { hasText: '/users' }).count(), 1)

    // 6. R4 /apis RTL checks: REST path and method are isolated dir="ltr".
    await page.getByTestId('nav-apis').click()
    pane = page.locator('[data-tab-pane][data-active="true"]')
    assert.equal(await pane.locator('code[dir="ltr"]', { hasText: '/api/v1/users' }).count(), 1)
    assert.equal(await pane.locator('code[dir="ltr"]', { hasText: 'GET' }).count(), 1)

    // 7. Switch back to en-US -> html[dir="ltr"] restored cleanly with no layout overflow.
    await page.getByTestId('lang-en').click()
    const ltrHtml = await page.evaluate(() => ({ lang: document.documentElement.lang, dir: document.documentElement.dir }))
    assert.deepEqual(ltrHtml, { lang: 'en-US', dir: 'ltr' })
    await assertViewportClean(page, 'apis@768-ltr-regression')

    assert.deepEqual(pageErrors, [], `unexpected page errors: ${JSON.stringify(pageErrors)}`)
    process.stdout.write('native-rtl R1-R4/ur-PK-auto-dir/390-768-1280/dialogs/stickyEnd/ltr-regression=PASS\n')
  } finally {
    await browser.close()
  }
})().catch(err => {
  process.stderr.write(`${err.stack}\n`)
  process.exitCode = 1
})
