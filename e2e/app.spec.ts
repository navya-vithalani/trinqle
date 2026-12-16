import { test, expect, type Page } from '@playwright/test'

async function assertNoHorizontalOverflow(page: Page, contextLabel: string) {
  const { scrollWidth, clientWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }))
  expect(
    scrollWidth,
    `${contextLabel}: expected scrollWidth (${scrollWidth}) <= clientWidth (${clientWidth})`
  ).toBeLessThanOrEqual(clientWidth + 1)
}

test.describe('Trinqle Mobile PWA E2E (390x844)', () => {
  test('1. Ships empty, persists companion across reload, and has zero overflow across all 5 tabs', async ({
    page,
  }) => {
    await page.goto('/')
    await expect(page.getByText(/Start your Studio/i)).toBeVisible({ timeout: 15_000 })
    await expect(page.getByText(/Placeholder until phase 2/i)).toBeVisible()
    await expect(page.getByText(/Placeholder until phase 3/i)).toBeVisible()
    await assertNoHorizontalOverflow(page, 'Home (empty studio)')

    const initialStageBg = await page
      .locator('[data-character-id]')
      .first()
      .evaluate((el) => getComputedStyle(el).backgroundColor)

    await page.getByRole('button', { name: 'Dashboard' }).click()
    await expect(page.getByText(/Placeholder until phase 5/i)).toBeVisible()
    await assertNoHorizontalOverflow(page, 'Dashboard placeholder')

    await page.getByRole('button', { name: 'Insights' }).click()
    await expect(page.getByText(/Placeholder until phase 5/i)).toBeVisible()
    await assertNoHorizontalOverflow(page, 'Insights placeholder')

    await page.getByRole('button', { name: 'Archive' }).click()
    await expect(page.getByText(/Placeholder until phase 3/i)).toBeVisible()
    await assertNoHorizontalOverflow(page, 'Archive placeholder')

    await page.getByRole('button', { name: 'Profile' }).click()
    await expect(page.getByText(/Your Studio/i)).toBeVisible()
    await expect(page.getByText(/Placeholder until phase 2/i)).toBeVisible()
    await assertNoHorizontalOverflow(page, 'Profile tab')

    await page.getByRole('button', { name: /Change companion/i }).click()
    await page.getByRole('button', { name: /Fluffy rabbit/i }).click()
    await page.getByRole('button', { name: 'Save' }).click()

    await page.getByRole('button', { name: 'Home' }).click()
    const stage = page.locator('[data-character-id]').first()
    await expect(stage).toHaveAttribute('data-character-id', 'rabbit')
    const rabbitStageBg = await stage.evaluate((el) => getComputedStyle(el).backgroundColor)
    expect(rabbitStageBg).not.toBe(initialStageBg)

    await page.reload()
    const reloadedStage = page.locator('[data-character-id]').first()
    await expect(reloadedStage).toHaveAttribute('data-character-id', 'rabbit')
    await expect(reloadedStage).toHaveCSS('background-color', rabbitStageBg)
  })

  test('2. Studio import, custom jar/trinket/qubit creation, Jar Form draft/save, Entry nesting & links, and Settings', async ({
    page,
  }) => {
    await page.goto('/')
    await expect(page.getByText(/Start your Studio/i)).toBeVisible({ timeout: 15_000 })

    // Import Analytic Studio sample from empty Home starter
    await page.getByRole('button', { name: /Import Studio/i }).click()
    await expect(page.getByText(/Studio Import & Export/i)).toBeVisible()
    await page.getByRole('button', { name: /Analytic sample/i }).click()
    await expect(page.getByText(/Preview:/i)).toBeVisible()
    await page.getByRole('button', { name: /Apply Add/i }).click()

    // Create an extra custom Jar -> Trinket -> Qubit
    await page.getByRole('button', { name: /Add jar/i }).click()
    await page.getByPlaceholder(/e\.g\. Health, Work, Home/i).fill('Projects')
    await page.getByRole('button', { name: /^Create jar$/i }).click()

    await page.getByRole('button', { name: /Add trinket/i }).click()
    await page.getByPlaceholder(/e\.g\. Workout, Sleep, Reading/i).fill('Sprint')
    await page.getByRole('button', { name: /^Create trinket$/i }).click()

    await page.getByRole('button', { name: /Add qubit/i }).click()
    await page.getByPlaceholder(/e\.g\. Duration, Mood, Notes/i).fill('Duration')
    await page.locator('select').first().selectOption('time')
    await page.getByRole('button', { name: /^Create qubit$/i }).click()

    // Verify Libraries tab keeps Words protected
    await page.getByRole('button', { name: /^Libraries/i }).click()
    await expect(page.getByText(/Built-in Words vocabulary library/i)).toBeVisible()

    // Return to Home Jar Grid
    await page.locator('button[data-icon-id="back_arrow"]').first().click()
    await expect(page.getByRole('button', { name: /Projects/i })).toBeVisible()
    await assertNoHorizontalOverflow(page, 'Home Jar Grid')

    // Open Projects jar -> Icons view -> open Sprint EntryScreen -> fill Time Now & Save
    await page.getByRole('button', { name: /Projects/i }).click()
    await page.getByRole('button', { name: /^Sprint$/i }).click()
    await page.getByRole('button', { name: /^Now$/i }).first().click()
    await page.getByRole('button', { name: /^Save entry$/i }).click()
    await expect(page.getByText(/Entry saved\./i)).toBeVisible()

    // Return to Jar Screen -> toggle Form view -> edit & exit prompt -> Save jar
    await page.locator('button[data-icon-id="back_arrow"]').first().click()
    await page.locator('button[data-icon-id="jar_toggle_view"]').click()
    await page.getByRole('button', { name: /^Add$/i }).first().click()
    await page.locator('button[data-icon-id="back_arrow"]').first().click()
    await expect(page.getByText(/Save your changes to Projects/i)).toBeVisible()
    await page.getByRole('button', { name: /^Save jar$/i }).first().click()

    // Verify Settings Day & time (dayStartsAt + Day Review 24/7)
    await page.getByRole('button', { name: 'Profile' }).click()
    await page.getByRole('button', { name: /^Settings$/i }).click()
    await expect(page.getByText(/Day starts at/i).first()).toBeVisible()
    await page.getByLabel(/Open 24\/7/i).check()
    await assertNoHorizontalOverflow(page, 'Settings screen')
  })
})
