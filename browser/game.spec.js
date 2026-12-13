import { test, expect } from '@playwright/test'

function watch(page, errors) {
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
}
async function enter(page, button) {
  await page.goto('/')
  await expect(page.locator('#status')).toHaveClass(/online/)
  await page.getByRole('button', { name: button, exact: true }).click()
  await expect(page.locator('#hud')).toBeVisible()
  await expect(page.locator('#place')).not.toBeEmpty()
}
async function drag(page, button, x, y) {
  await page.mouse.move(528, 300)
  await page.mouse.down({ button })
  await page.mouse.move(528 + x, 300 + y, { steps: 5 })
  await page.mouse.up({ button })
}

test('menu, gear, settings, touch layout and saved preferences', async ({ page }) => {
  const errors = []
  watch(page, errors)
  await page.goto('/')
  await expect(page.getByRole('heading', { name: /Ronin/ })).toBeVisible()
  await page.keyboard.press('ArrowDown')
  await expect(page.locator('nav .active')).toHaveText('Training')
  await page.getByRole('button', { name: 'Armory' }).click()
  await page.getByLabel('Name').fill('Mio')
  await page.getByLabel('Headwear').selectOption('kabuto')
  await page.getByRole('button', { name: 'Jade' }).click()
  await expect(page.locator('#dummy')).toBeVisible()
  await page.getByText('Done').click()
  await page.getByRole('button', { name: 'Settings' }).click()
  await page.getByLabel('Blood & dismemberment').uncheck()
  await page.getByLabel('Graphics').selectOption('Low')
  await page.getByText('Done').click()
  await page.reload()
  await page.getByRole('button', { name: 'Armory' }).click()
  await expect(page.getByLabel('Name')).toHaveValue('Mio')
  await expect(page.getByLabel('Headwear')).toHaveValue('kabuto')
  await page.keyboard.press('Escape')
  await page.setViewportSize({ width: 390, height: 844 })
  for (const btn of await page.locator('nav button').all()) await expect(btn).toBeInViewport({ ratio: 1 })
  await page.getByRole('button', { name: 'Controls' }).click()
  await expect(page.getByText('Guard & deflect')).toBeVisible()
  expect(errors).toEqual([])
})

test('training starts on input, receives swings and guard, restarts and exits', async ({ page }) => {
  const errors = []
  watch(page, errors)
  await enter(page, 'Training')
  await expect(page.locator('#objective')).toHaveText('Move or drag to begin')
  await drag(page, 'left', -203, 13)
  await expect(page.locator('#objective')).toContainText('Takeshi')
  await expect(page.locator('#stamina')).not.toHaveCSS('transform', 'matrix(1, 0, 0, 1, 0, 0)')
  await page.mouse.down({ button: 'right' })
  await page.mouse.move(460, 225, { steps: 4 })
  await expect(page.locator('#guard')).toBeVisible()
  await page.mouse.up({ button: 'right' })
  await expect(page.locator('#guard')).toBeHidden()
  await page.keyboard.press('r')
  await expect(page.locator('#objective')).toHaveText('Move or drag to begin')
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Return to title' }).click()
  await expect(page.locator('#home')).toBeVisible()
  await page.getByRole('button', { name: 'Training' }).click()
  await expect(page.locator('#world')).toBeVisible()
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Return to title' }).click()
  await expect(page.locator('#home')).toBeVisible()
  expect(errors).toEqual([])
})

test('two renderers share a province, then travel independently', async ({ browser, page }) => {
  const errors = []
  const second = await browser.newPage({
    baseURL: test.info().project.use.baseURL,
    viewport: { width: 960, height: 640 },
  })
  for (const [p, name] of [
    [page, 'Hana'],
    [second, 'Ren'],
  ]) {
    watch(p, errors)
    await p.addInitScript(
      (n) => (localStorage.ronin = JSON.stringify({ name: n, quality: 'Balanced' })),
      name
    )
  }
  await Promise.all([enter(page, 'Enter World'), enter(second, 'Enter World')])
  await expect(page.locator('#labels')).toContainText('Ren')
  await page.keyboard.press('m')
  await expect(page.locator('#map svg')).toBeVisible()
  await expect(page.locator('.atlas')).toContainText('2 / 64')
  await page.keyboard.press('m')
  await expect(page.locator('dialog')).toBeHidden()
  await page.keyboard.press('m')
  await page.getByRole('button', { name: 'Travel to Kasumi' }).click()
  await expect(page.locator('#place')).toHaveText('Kasumi Valley')
  await expect(second.locator('#place')).toHaveText('Akane Valley')
  await second.close()
  expect(errors).toEqual([])
})
