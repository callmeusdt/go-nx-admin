// Use the shared Playwright runner against an isolated Vite fixture server.
const { firefox } = require('playwright')
const assert = require('node:assert/strict')
const base = process.env.NX_EDITOR_QA_URL || 'http://172.18.0.1:19514'
if (!/^http:\/\/(127\.0\.0\.1|172\.18\.0\.1):\d+$/.test(base)) throw new Error('Local test fixture URL required')
;(async () => {
  const browser = await firefox.launch({ headless: true })
  try {
    const context = await browser.newContext()
    const page = await context.newPage()
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    await page.goto(`${base}/tests/rich-editor.html`)
    const editor = page.locator('.tiptap')
    await editor.waitFor()
    assert.equal(await editor.textContent(), 'Initial article')
    // Without onPickImage, no insert-image toolbar button is rendered.
    assert.equal(await page.locator('button[title="Insert image"]').count(), 0)

    await page.getByRole('button', { name: 'Replace value', exact: true }).click()
    await page.waitForTimeout(100)
    assert.equal(await editor.textContent(), 'Server replacement', 'controlled value must update editor')
    assert.equal(await page.getByTestId('change-count').textContent(), '0', 'controlled replacement must not emit a user edit')
    assert.equal(await editor.getAttribute('id'), 'article-body')
    assert.equal(await editor.getAttribute('aria-describedby'), 'article-help')
    assert.equal(await editor.getAttribute('role'), 'textbox')
    await page.getByRole('button', { name: 'Toggle readonly', exact: true }).click()
    assert.equal(await editor.getAttribute('contenteditable'), 'false')
    assert.equal(await editor.getAttribute('aria-readonly'), 'true')
    await page.getByRole('button', { name: 'Toggle readonly', exact: true }).click()
    await editor.fill('User edit')
    assert.ok(Number(await page.getByTestId('change-count').textContent()) > 0)
    assert.ok((await page.getByTestId('stored-html').textContent()).includes('User edit'))

    // Safe root-relative and https URLs insert <img>; unsafe URLs and sync throw do not.
    const insertBtn = page.locator('button[title="Insert image"]')
    await page.getByTestId('mode-relative').click()
    await insertBtn.waitFor()
    await insertBtn.click()
    await page.waitForTimeout(50)
    assert.equal(await editor.locator('img[src="/uploads/2026/demo.png"]').count(), 1)

    // Move selection past the newly inserted image so the second insert appends instead of replacing.
    await editor.click()
    await page.keyboard.press('End')
    await page.keyboard.press('Enter')

    await page.getByTestId('mode-https').click()
    await insertBtn.click()
    await page.waitForTimeout(50)
    assert.equal(await editor.locator('img[src="https://cdn.example.test/pic.png"]').count(), 1)
    const countBeforeUnsafe = await editor.locator('img').count()
    assert.ok(countBeforeUnsafe >= 1)

    for (const mode of ['mode-proto', 'mode-backslash', 'mode-js', 'mode-throw']) {
      await page.getByTestId(mode).click()
      await insertBtn.click()
      await page.waitForTimeout(50)
    }
    assert.equal(await editor.locator('img').count(), countBeforeUnsafe, 'unsafe URLs or sync throw must not insert extra images')
    assert.equal(await editor.locator('img[src="https://cdn.example.test/pic.png"]').count(), 1, 'unsafe URLs must not replace existing image')

    // Async resolve arriving after editor switched to readOnly must not mutate content.
    await page.getByTestId('mode-deferred').click()
    await insertBtn.click()
    await page.getByRole('button', { name: 'Toggle readonly', exact: true }).click()
    await page.getByTestId('resolve-deferred').click()
    await page.waitForTimeout(50)
    assert.equal(await editor.locator('img[src="/uploads/late.png"]').count(), 0)

    assert.deepEqual(errors, [])
    await context.close()
    process.stdout.write('rich-editor controlled/readonly/accessibility/onPickImage=PASS\n')
  } finally { await browser.close() }
})().catch(error => { process.stderr.write(`${error.stack}\n`); process.exitCode = 1 })
