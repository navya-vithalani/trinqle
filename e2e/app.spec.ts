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

async function completeOnboardingInPracticeMode(page: Page) {
  await expect(page.getByRole('dialog', { name: /Welcome to Trinqle/i })).toBeVisible({
    timeout: 15_000,
  })
  // Step 0 (Welcome) -> Next
  await page.getByRole('button', { name: /^Next$/i }).click()
  // Step 1 (Theme & companion) -> Next
  await page.getByRole('button', { name: /^Next$/i }).click()
  // Step 2 (Day boundary & Day Review) -> Next
  await page.getByRole('button', { name: /^Next$/i }).click()
  // Step 3 (Modules) -> Next
  await page.getByRole('button', { name: /^Next$/i }).click()
  // Step 4 (Studio) -> Next (keep empty)
  await page.getByRole('button', { name: /^Next$/i }).click()
  // Step 5 (First Chapter -> Schedule start in Practice Mode until start date) -> Done
  await page.getByRole('button', { name: /Schedule start/i }).click()
  await page.getByRole('button', { name: /^Done$/i }).click()
  await expect(page.getByRole('dialog', { name: /Welcome to Trinqle/i })).toHaveCount(0)
}

test.describe('Trinqle Mobile PWA E2E (390x844)', () => {
  test('1. Onboarding -> Practice Mode Home, Chapter Heatmap & Calendar, zero overflow across all 5 tabs, companion persistence', async ({
    page,
  }) => {
    await page.goto('/')
    await expect(page.getByRole('dialog', { name: /Welcome to Trinqle/i })).toBeVisible({
      timeout: 15_000,
    })
    await assertNoHorizontalOverflow(page, 'Onboarding Step 1')
    await completeOnboardingInPracticeMode(page)

    await expect(page.getByText(/Start your Studio/i)).toBeVisible({ timeout: 15_000 })
    await expect(page.getByText(/Placeholder until phase 2/i)).toHaveCount(0)
    await expect(page.getByText(/Placeholder until phase 3/i)).toHaveCount(0)
    await expect(page.getByLabel('Chapter Heatmap')).toBeVisible()
    await expect(page.getByLabel('Month Calendar')).toBeVisible()
    await assertNoHorizontalOverflow(page, 'Home (empty studio + Practice Mode)')

    // Practice Mode strip opens Practice Mode modal
    await page.getByRole('button', { name: /Practice Mode/i }).first().click()
    await expect(page.getByRole('dialog', { name: /Practice Mode/i })).toBeVisible()
    await assertNoHorizontalOverflow(page, 'Practice Mode modal')
    await page.getByRole('button', { name: /Close Practice Mode/i }).click()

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
    await expect(page.getByText(/Placeholder until phase 3/i)).toHaveCount(0)
    await expect(page.getByRole('button', { name: /Captures & Inbox/i })).toBeVisible()
    await expect(page.getByRole('button', { name: /Import ZIP/i })).toBeVisible()
    await assertNoHorizontalOverflow(page, 'Archive screen')

    await page.getByRole('button', { name: 'Profile' }).click()
    await expect(page.getByText(/Your Studio/i)).toBeVisible()
    await expect(page.getByText(/Backup & Data/i)).toBeVisible()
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
    await expect(page.getByRole('dialog', { name: /Welcome to Trinqle/i })).toHaveCount(0)
    const reloadedStage = page.locator('[data-character-id]').first()
    await expect(reloadedStage).toHaveAttribute('data-character-id', 'rabbit')
    await expect(reloadedStage).toHaveCSS('background-color', rabbitStageBg)
  })

  test('2. Merged Starter Studio, Gallery, custom jar/trinket/qubit, Settings 24/7 Day Review & 5-step Day Review flow', async ({
    page,
  }) => {
    await page.goto('/')
    await completeOnboardingInPracticeMode(page)
    await expect(page.getByText(/Start your Studio/i)).toBeVisible({ timeout: 15_000 })

    // Import merged Starter Studio via Review summary modal
    await page.getByRole('button', { name: /Import Studio/i }).click()
    await expect(page.getByText(/Studio Import & Export/i)).toBeVisible()
    await page.getByRole('button', { name: /Starter Studio/i }).click()
    await expect(page.getByText(/Preview:/i)).toBeVisible()
    await page.getByRole('button', { name: /Review & Add/i }).click()
    await page.getByRole('button', { name: /^Save changes$/i }).click()
    await expect(page.getByRole('dialog', { name: /Import Starter Studio/i })).toHaveCount(0)
    await expect(page.getByRole('dialog', { name: /Import or export Studio/i })).toHaveCount(0)

    // Verify bottom Navbar is completely hidden inside Studio, 4 header icons don't overflow, and Gallery opens
    await expect(page.getByRole('navigation')).toHaveCount(0)
    await assertNoHorizontalOverflow(page, 'Studio 4-icon header')
    await page.getByRole('button', { name: /^Gallery$/i }).first().click()
    await expect(page.getByRole('dialog', { name: /Studio Gallery/i })).toBeVisible()
    await expect(page.getByText(/Question of the Day/i)).toBeVisible()
    await assertNoHorizontalOverflow(page, 'Studio Gallery modal')
    await page.getByRole('dialog', { name: /Studio Gallery/i }).locator('button[data-icon-id="modal_close"]').click()
    await expect(page.getByRole('dialog', { name: /Studio Gallery/i })).toHaveCount(0)

    // Add custom Projects Jar -> Trinket -> Qubit
    await page.getByRole('button', { name: /Edit Mode/i }).click()
    await page.getByRole('button', { name: /^Add jar$/i }).click()
    await page.getByPlaceholder(/e\.g\. Health, Work, Home/i).fill('Projects')

    await page.getByRole('button', { name: /Add first trinket/i }).click()
    await page.getByRole('button', { name: /Add qubit to New trinket/i }).click()
    await expect(page.getByRole('region', { name: /Qubit/i })).toBeVisible()
    await assertNoHorizontalOverflow(page, 'Studio Qubit Sheet')

    await page.getByRole('button', { name: /^Save\s*\(/i }).click()
    await expect(page.getByText(/Save studio changes/i)).toBeVisible()
    await page.getByRole('button', { name: /^Save changes$/i }).click()
    await expect(page.getByRole('dialog', { name: /Save studio changes/i })).toHaveCount(0)

    await page.locator('button[data-icon-id="back_arrow"]').first().click()
    await expect(page.getByRole('button', { name: /Projects/i }).first()).toBeVisible()
    await assertNoHorizontalOverflow(page, 'Home Jar Grid')

    // Log entry in Projects jar
    await page.getByRole('button', { name: /Projects/i }).first().click()
    await page.getByRole('button', { name: /New trinket/i }).click()
    await page.getByRole('button', { name: /^Save$/i }).click()
    await expect(page.getByText(/Please fill core field/i)).toBeVisible()
    await page.getByRole('button', { name: /Question 1/i }).click()
    await page.getByRole('button', { name: /^Save$/i }).click()
    await expect(page.getByText(/Entry saved/i)).toBeVisible()
    await page.getByRole('button', { name: /^Exit$/i }).click()

    // Enable 24/7 Day Review window in Settings so Day Review opens immediately
    await page.getByRole('button', { name: 'Profile' }).click()
    await page.getByRole('button', { name: /^Settings$/i }).click()
    await expect(page.getByText(/Day starts at/i).first()).toBeVisible()
    await page.getByLabel(/Open 24\/7/i).check()
    await assertNoHorizontalOverflow(page, 'Settings screen')
    await page.getByRole('button', { name: /^Back$/i }).click()

    // Complete Day Review (separate Intro -> 4 progress-bar steps) from Home
    await page.getByRole('button', { name: 'Home' }).click()
    await page.getByRole('button', { name: /Day Review/i }).click()
    const reviewDialog = page.getByRole('dialog', { name: /Day Review for/i })
    await expect(reviewDialog).toBeVisible()
    await expect(reviewDialog.getByRole('progressbar')).toHaveCount(0)
    await reviewDialog.getByLabel('Day title').fill('First calm night')
    await reviewDialog.getByRole('button', { name: 'Great' }).click()
    await reviewDialog.getByRole('button', { name: /Continue/i }).click() // -> Step 1 of 4 (Inbox)
    await expect(reviewDialog.getByRole('progressbar')).toBeVisible()
    await reviewDialog.getByRole('button', { name: /Continue/i }).click() // -> Step 2 (Entries)
    await reviewDialog.getByRole('button', { name: /Continue/i }).click() // -> Step 3 (Unlogged)
    await reviewDialog.getByRole('button', { name: /Continue/i }).click() // -> Step 4 (Overview)
    await assertNoHorizontalOverflow(page, 'Day Review Overview')
    await reviewDialog.getByRole('button', { name: /Save day/i }).click()
    await expect(page.getByText(/Saved today/i)).toBeVisible()
  })

  test('3. Quick Capture -> Inbox -> Structuring -> Draft Resume -> Archive live search', async ({
    page,
  }) => {
    await page.goto('/')
    await completeOnboardingInPracticeMode(page)
    await expect(page.getByText(/Start your Studio/i)).toBeVisible({ timeout: 15_000 })

    // Create 1 Jar + 1 Trinket + 1 Text Qubit
    await page.getByRole('button', { name: /^Create in Studio$/i }).click()
    await page.getByRole('button', { name: /Edit Mode/i }).click()
    await page.getByRole('button', { name: /^New Jar$/i }).click()
    await page.getByPlaceholder(/e\.g\. Health, Work, Home/i).fill('Journal')
    await page.getByRole('button', { name: /Add first trinket/i }).click()
    await page.getByRole('button', { name: /^Save\s*\(/i }).click()
    await page.getByRole('button', { name: /^Save changes$/i }).click()
    await expect(page.getByRole('dialog', { name: /Save studio changes/i })).toHaveCount(0)
    await page.locator('button[data-icon-id="back_arrow"]').first().click()

    // Quick Capture -> Type -> Label -> Later
    await page.locator('[data-character-id]').first().click()
    await expect(page.getByRole('menu')).toBeVisible({ timeout: 5000 })
    await page.getByRole('menuitem', { name: 'Type' }).click()
    await page.getByLabel('Quick capture text').fill('Quiet sunset walk along the canal')
    await page.getByRole('button', { name: /Save capture/i }).click()
    await page.getByLabel('Capture label').fill('Canal walk')
    await page.getByRole('button', { name: /^Later$/i }).click()

    // Inbox -> WordRangeSelector -> File as -> Save draft -> Resume & Save
    await page.getByText(/1 item waiting in Inbox/i).click()
    await page.getByText('Canal walk').click()
    const reviewModal = page.getByRole('dialog', { name: /Review capture/i })
    await expect(reviewModal).toBeVisible()
    await reviewModal.getByRole('button', { name: 'sunset', exact: true }).click()
    await reviewModal.getByRole('button', { name: 'walk', exact: true }).click()
    await reviewModal.getByRole('button', { name: /^File as$/i }).click()
    await reviewModal.getByRole('button', { name: /^Open entry$/i }).click()
    await page.getByRole('button', { name: /^Save draft$/i }).click()

    await reviewModal.getByRole('button', { name: /Back to Inbox/i }).click()
    await page.getByRole('button', { name: /Unfinished entry/i }).click()
    await page.getByRole('button', { name: /^Save$/i }).click()
    await page.getByRole('button', { name: /^Back$/i }).click()

    // Archive live search finds the filed capture/entry text
    await page.getByRole('button', { name: 'Archive' }).click()
    await page.getByLabel('Search archive').fill('Canal walk')
    await expect(page.getByText('Canal walk').first()).toBeVisible({ timeout: 5000 })
  })
})
