const { firefox } = require('playwright')
const assert = require('node:assert/strict')

const base = process.env.NX_NOTIFY_QA_URL || 'http://172.18.0.1:19518'
if (!/^http:\/\/(127\.0\.0\.1|172\.18\.0\.1):\d+$/.test(base)) throw Error('Local test fixture URL required')

;(async () => {
  const browser = await firefox.launch({ headless: true })
  try {
    const context = await browser.newContext()
    const page = await context.newPage({ viewport: { width: 390, height: 700 } })
    const pageErrors = []
    page.on('pageerror', err => pageErrors.push(err.message))

    await page.goto(`${base}/tests/notify-bell.html`)
    const bell = page.locator('button[title="Open notifications"]')
    await bell.waitFor()

    // Check 390, 768, 1280 viewports: no horizontal overflow, TabBar keeps usable width, popover stays inside viewport.
    for (const width of [390, 768, 1280]) {
      await page.setViewportSize({ width, height: 700 })
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)
      assert.equal(overflow, false, `horizontal overflow at ${width}px`)
      const tabWidth = await page.getByTestId('tab-bar').evaluate(el => el.getBoundingClientRect().width)
      assert.ok(tabWidth >= 80, `TabBar squeezed too narrow (${tabWidth}px) at ${width}px`)

      await bell.click()
      const pop = page.locator('[data-radix-popper-content-wrapper]')
      await pop.waitFor()
      const box = await pop.evaluate(el => el.getBoundingClientRect())
      assert.ok(box.left >= 0 && box.right <= width + 1, `popover clipped at ${width}px: ${JSON.stringify(box)}`)
      await page.keyboard.press('Escape')
    }

    // Mute toggle persists to localStorage and sound playback never throws.
    await page.setViewportSize({ width: 390, height: 700 })
    await bell.click()
    await page.locator('button[title="Mute"]').click()
    assert.equal(await page.evaluate(() => localStorage.getItem('nx-notify-qa-muted')), 'true')

    // Lock screen closes the open popover immediately (simulate programmatic lock trigger).
    await page.getByTestId('toggle-lock').evaluate(el => el.click())
    await page.locator('[data-radix-popper-content-wrapper]').waitFor({ state: 'detached' })
    await page.getByTestId('toggle-lock').evaluate(el => el.click())

    // Playing sound while muted returns suppressed without unhandled promise rejections.
    await page.getByTestId('play-sound').click()
    await page.waitForFunction(() => document.querySelector('[data-testid="play-result"]')?.textContent === 'suppressed')

    // RTL layout keeps popover inside viewport and mark-all-read / clear work.
    await page.getByTestId('toggle-rtl').click()
    await bell.click()
    const rtlPop = page.locator('[data-radix-popper-content-wrapper]')
    await rtlPop.waitFor()
    const rtlBox = await rtlPop.evaluate(el => el.getBoundingClientRect())
    assert.ok(rtlBox.left >= 0 && rtlBox.right <= 391, `RTL popover clipped: ${JSON.stringify(rtlBox)}`)

    await page.getByText('Mark all as read').click()
    await page.getByText('Clear').click()
    await page.getByText('No notifications').waitFor()
    await page.keyboard.press('Escape')

    // Language switcher renders SVG flag in both collapsed trigger and expanded options.
    const langTrigger = page.locator('button[title="Change language"]')
    await langTrigger.waitFor()
    assert.equal(await langTrigger.locator('svg[data-flag="US"]').count(), 1)
    await langTrigger.click()
    const menuItems = page.locator('[role="menuitem"]')
    assert.equal(await menuItems.count(), 2)
    assert.equal(await menuItems.nth(0).locator('svg[data-flag="CN"]').count(), 1)
    assert.equal(await menuItems.nth(1).locator('svg[data-flag="US"]').count(), 1)
    await menuItems.nth(0).click()
    const zhLangTrigger = page.locator('button[title="切换语言"]')
    await zhLangTrigger.waitFor()
    assert.equal(await zhLangTrigger.locator('svg[data-flag="CN"]').count(), 1)

    assert.deepEqual(pageErrors, [])

    process.stdout.write('notify-bell + locale-flag SVG collapsed/expanded=PASS\n')
  } finally {
    await browser.close()
  }
})().catch(error => {
  process.stderr.write(`${error.stack}\n`)
  process.exitCode = 1
})
