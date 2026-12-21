let playwright
try {
  playwright = require('/root/playwright/node_modules/playwright')
} catch {
  playwright = require('playwright')
}
const { firefox } = playwright
const assert = require('node:assert/strict')

const base = process.env.NX_PERM_QA_URL || 'http://127.0.0.1:19514'
if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(base)) throw Error('Local test fixture URL required')

async function activePane(page) {
  const pane = page.locator('[data-tab-pane][data-active="true"]')
  await pane.waitFor()
  return pane
}

;(async () => {
  const browser = await firefox.launch({ headless: true })
  try {
    const context = await browser.newContext()
    const page = await context.newPage({ viewport: { width: 1280, height: 800 } })
    const pageErrors = []
    page.on('pageerror', err => pageErrors.push(err.message))

    await page.goto(`${base}/tests/native-permissions.html`)

    // 1. Zero-permission principal: all 6 native pages show permission alert and make zero resource requests.
    const routes = [
      { btn: 'nav-users', forbiddenApi: '/users' },
      { btn: 'nav-roles', forbiddenApi: '/roles' },
      { btn: 'nav-menus', forbiddenApi: '/menus' },
      { btn: 'nav-apis', forbiddenApi: '/apis' },
      { btn: 'nav-login-logs', forbiddenApi: '/login-logs' },
      { btn: 'nav-audit-logs', forbiddenApi: '/audit-logs' },
    ]
    for (const route of routes) {
      await page.getByTestId(route.btn).click()
      const pane = await activePane(page)
      const alert = pane.getByRole('alert')
      await alert.waitFor({ state: 'visible' })
      assert.ok((await alert.textContent()).includes('permission'), `expected permission alert on ${route.btn}`)
      assert.equal(await pane.locator('table').count(), 0, `table must not render without list permission on ${route.btn}`)
    }
    const noneCalls = await page.evaluate(() => window.__apiCalls)
    for (const forbidden of ['/users', '/roles', '/menus', '/apis', '/login-logs', '/audit-logs']) {
      assert.equal(noneCalls.includes(forbidden), false, `zero-permission principal must not call ${forbidden}: ${JSON.stringify(noneCalls)}`)
    }

    // 2. P1 /users read-only (users:list ONLY, intentionally NO roles:list): renders rows, zero error alert, no /roles fetch, no write/action controls.
    await page.getByTestId('nav-users').click()
    await page.getByTestId('p-users-ro').click()
    let pane = await activePane(page)
    await pane.getByText('alice').waitFor({ state: 'visible' })
    assert.equal(await pane.getByRole('alert').count(), 0, 'users:list-only must not show loadFailed alert')
    assert.equal(await pane.getByRole('button', { name: 'Add user' }).count(), 0)
    assert.equal(await pane.locator('thead th', { hasText: 'Actions' }).count(), 0)
    assert.equal(await pane.locator('input[type="checkbox"], [role="checkbox"]').count(), 0)
    const usersRoCalls = await page.evaluate(() => window.__apiCalls)
    assert.equal(usersRoCalls.includes('/roles'), false, 'users:list-only must not request /roles')
    // Online session dialog opens, but Kick button is hidden without online:kick.
    await pane.locator('button', { hasText: /Online/ }).click()
    const dlg = page.getByRole('dialog')
    await dlg.waitFor({ state: 'visible' })
    assert.equal(await dlg.getByRole('button', { name: 'Sign out session' }).count(), 0)
    await page.keyboard.press('Escape')
    await dlg.waitFor({ state: 'detached' })

    // 3. P1 scoped write (users:list + users:create): Create button appears, edit/delete/batch stay hidden.
    await page.getByTestId('p-users-create').click()
    pane = await activePane(page)
    await pane.getByRole('button', { name: 'Add user' }).waitFor({ state: 'visible' })
    assert.equal(await pane.locator('thead th', { hasText: 'Actions' }).count(), 0)

    // 4. P2 /roles read-only (roles:list ONLY, intentionally NO menus:list): renders rows, zero error alert, no /menus fetch, no write buttons.
    await page.getByTestId('nav-roles').click()
    await page.getByTestId('p-roles-ro').click()
    pane = await activePane(page)
    await pane.getByText('Operator', { exact: true }).waitFor({ state: 'visible' })
    assert.equal(await pane.getByRole('alert').count(), 0, 'roles:list-only must not show loadFailed alert')
    assert.equal(await pane.getByRole('button', { name: 'Add role' }).count(), 0)
    assert.equal(await pane.locator('thead th', { hasText: 'Actions' }).count(), 0)
    const rolesRoCalls = await page.evaluate(() => window.__apiCalls)
    assert.equal(rolesRoCalls.includes('/menus'), false, 'roles:list-only must not eagerly request /menus')

    // 5. P3 /menus read-only: renders tree, hides create/edit/delete.
    await page.getByTestId('nav-menus').click()
    await page.getByTestId('p-menus-ro').click()
    pane = await activePane(page)
    await pane.getByText('System', { exact: true }).waitFor({ state: 'visible' })
    assert.equal(await pane.getByRole('button', { name: 'Create Menu' }).count(), 0)
    assert.equal(await pane.locator('thead th', { hasText: 'Actions' }).count(), 0)

    // 6. P4 /apis read-only: renders rows, hides inline create card and delete/batch controls.
    await page.getByTestId('nav-apis').click()
    await page.getByTestId('p-apis-ro').click()
    pane = await activePane(page)
    await pane.getByText('List Users', { exact: true }).waitFor({ state: 'visible' })
    assert.equal(await pane.getByRole('button', { name: 'Create' }).count(), 0)
    assert.equal(await pane.locator('thead th', { hasText: 'Actions' }).count(), 0)

    // 7. P5 /login-logs & P6 /audit-logs read-only: both load rows cleanly.
    await page.getByTestId('p-logs-ro').click()
    await page.getByTestId('nav-login-logs').click()
    pane = await activePane(page)
    await pane.getByText('203.0.113.10', { exact: true }).waitFor({ state: 'visible' })
    await page.getByTestId('nav-audit-logs').click()
    pane = await activePane(page)
    await pane.getByText('/api/v1/users', { exact: true }).waitFor({ state: 'visible' })

    // 8. Admin principal sees full controls, and switching back to none/fail immediately drops grants across KeepAlive panes.
    await page.getByTestId('nav-users').click()
    await page.getByTestId('p-admin').click()
    pane = await activePane(page)
    await pane.getByRole('button', { name: 'Add user' }).waitFor({ state: 'visible' })
    await pane.locator('thead th', { hasText: 'Actions' }).waitFor({ state: 'visible' })

    // Switch principal to fail (500 on /auth/permissions) -> fail-closed on already-mounted KeepAlive pane.
    await page.getByTestId('p-fail').click()
    pane = await activePane(page)
    await pane.getByRole('alert').waitFor({ state: 'visible' })
    assert.equal(await pane.getByRole('button', { name: 'Add user' }).count(), 0)
    assert.equal(await pane.locator('table').count(), 0)

    assert.deepEqual(pageErrors, [], `unexpected page errors: ${JSON.stringify(pageErrors)}`)
    process.stdout.write('native-permissions P1-P6/ro-decoupling/principal-switch/fail-closed=PASS\n')
  } finally {
    await browser.close()
  }
})().catch(err => {
  process.stderr.write(`${err.stack}\n`)
  process.exitCode = 1
})
