const { firefox } = require('playwright')
const assert = require('node:assert/strict')

const base = process.env.NX_DIALOG_QA_URL || 'http://172.18.0.1:19520'
if (!/^http:\/\/(127\.0\.0\.1|172\.18\.0\.1):\d+$/.test(base)) throw Error('Local test fixture URL required')

;(async () => {
  const browser = await firefox.launch({ headless: true })
  try {
    const context = await browser.newContext()
    const page = await context.newPage({ viewport: { width: 1280, height: 800 } })
    const pageErrors = []
    page.on('pageerror', err => pageErrors.push(err.message))

    await page.goto(`${base}/tests/multi-dialog.html`)
    await page.getByTestId('open-1').waitFor()

    // Layer 1 opens
    await page.getByTestId('open-1').click()
    const d1 = page.getByTestId('dialog-1')
    await d1.waitFor()
    await page.getByTestId('layer1-input').fill('keep-my-draft')
    assert.equal(await d1.getAttribute('data-dialog-depth'), '1')
    assert.equal(await d1.getAttribute('data-dialog-topmost'), 'true')

    // Layer 2 (nested inside Dialog 1) opens on top
    await page.getByTestId('open-2').click()
    const d2 = page.getByTestId('dialog-2')
    await d2.waitFor()
    assert.equal(await d1.getAttribute('data-dialog-topmost'), 'false')
    assert.equal(await d2.getAttribute('data-dialog-depth'), '2')
    assert.equal(await d2.getAttribute('data-dialog-topmost'), 'true')

    // Layer 3 (declared BEFORE Dialog 1 in JSX!) opens on top of Layer 2
    await page.getByTestId('open-3').click()
    const d3 = page.getByTestId('dialog-3')
    await d3.waitFor()
    assert.equal(await d2.getAttribute('data-dialog-topmost'), 'false')
    assert.equal(await d3.getAttribute('data-dialog-depth'), '3')
    assert.equal(await d3.getAttribute('data-dialog-topmost'), 'true')

    const z1 = await d1.evaluate(el => Number(getComputedStyle(el).zIndex))
    const z2 = await d2.evaluate(el => Number(getComputedStyle(el).zIndex))
    const z3 = await d3.evaluate(el => Number(getComputedStyle(el).zIndex))
    assert.ok(z1 < z2 && z2 < z3, `z-index must strictly increase: ${z1}, ${z2}, ${z3}`)

    // Hit-testing on Layer 3 button must hit Layer 3, not lower dialogs
    const hitLayer3 = await page.getByTestId('open-confirm').evaluate(el => {
      const r = el.getBoundingClientRect()
      const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
      return !!top && (top === el || el.contains(top))
    })
    assert.equal(hitLayer3, true, 'Layer 3 button was occluded by another layer')

    // Select inside Layer 3 must float ABOVE Layer 3 and selecting must not dismiss any dialog
    await page.locator('button[aria-label="Layer 3 select"]').click()
    const selectContent = page.locator('[role="listbox"]')
    await selectContent.waitFor()
    const zSelect = await selectContent.evaluate(el => {
      let cur = el
      while (cur && getComputedStyle(cur).zIndex === 'auto') cur = cur.parentElement
      return Number(getComputedStyle(cur).zIndex)
    })
    assert.ok(zSelect > z3, `Select z-index (${zSelect}) must be above Layer 3 (${z3})`)
    await page.getByRole('option', { name: 'Beta Option' }).click()
    assert.equal(await page.getByTestId('layer3-choice').textContent(), 'beta')
    assert.equal(await d1.count(), 1)
    assert.equal(await d2.count(), 1)
    assert.equal(await d3.count(), 1)

    // Layer 4 ConfirmDialog opens on top of Layer 3
    await page.getByTestId('open-confirm').click()
    const d4 = page.locator('[data-dialog-depth="4"]')
    await d4.waitFor()
    assert.equal(await d3.getAttribute('data-dialog-topmost'), 'false')
    assert.equal(await d4.getAttribute('data-dialog-topmost'), 'true')

    // Confirm action closes Layer 4 only and updates counter
    await page.getByText('Yes Confirm').click()
    await d4.waitFor({ state: 'detached' })
    assert.equal(await page.getByTestId('confirmed-count').textContent(), '1')
    assert.equal(await d3.getAttribute('data-dialog-topmost'), 'true')

    // Pressing Escape peels off strictly one layer at a time (3 -> 2 -> 1 -> 0)
    await page.keyboard.press('Escape')
    await d3.waitFor({ state: 'detached' })
    assert.equal(await d2.count(), 1)
    assert.equal(await d2.getAttribute('data-dialog-topmost'), 'true')

    await page.keyboard.press('Escape')
    await d2.waitFor({ state: 'detached' })
    assert.equal(await d1.count(), 1)
    assert.equal(await d1.getAttribute('data-dialog-topmost'), 'true')
    assert.equal(await page.getByTestId('layer1-input').inputValue(), 'keep-my-draft')

    await page.keyboard.press('Escape')
    await d1.waitFor({ state: 'detached' })

    // Floating CSS variable resets back to default 60 when stack is empty
    const resetFloatingZ = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--nx-floating-z').trim())
    assert.equal(resetFloatingZ, '60')

    // 390px narrow + RTL sanity check with 2 layers
    await page.setViewportSize({ width: 390, height: 700 })
    await page.getByTestId('toggle-rtl').click()
    await page.getByTestId('open-1').click()
    await d1.waitFor()
    await page.getByTestId('open-2').click()
    await d2.waitFor()
    assert.equal(await d2.getAttribute('data-dialog-depth'), '2')
    assert.deepEqual(pageErrors, [])

    process.stdout.write('multi-dialog 4-layers + reverse-DOM-order + select-above + escape-peel + RTL=PASS\n')
  } finally {
    await browser.close()
  }
})().catch(error => {
  process.stderr.write(`${error.stack}\n`)
  process.exitCode = 1
})
