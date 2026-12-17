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
    await expect(page.getByText(/Placeholder until phase 2/i)).toHaveCount(0)
    await expect(page.getByText(/Placeholder until phase 3/i)).toBeVisible()
    await assertNoHorizontalOverflow(page, 'Home (empty studio)')

    // Verify V2 Chapter Strip -> Chapter Overview -> Storybook Builder preview UI
    await page.getByLabel(/Chapter strip:/i).click()
    await expect(page.getByRole('dialog', { name: /Chapter Overview/i })).toBeVisible()
    await page.getByRole('button', { name: /Open Storybook Builder/i }).click()
    await expect(page.getByRole('dialog', { name: /Storybook Builder/i })).toBeVisible()
    await assertNoHorizontalOverflow(page, 'Storybook Builder')
    await page.getByRole('button', { name: /^Close$/i }).last().click()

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
    await expect(page.getByRole('button', { name: /Captures & Inbox/i })).toBeVisible()
    await assertNoHorizontalOverflow(page, 'Archive placeholder')

    await page.getByRole('button', { name: 'Profile' }).click()
    await expect(page.getByText(/Your Studio/i)).toBeVisible()
    await expect(page.getByText(/Backup & Data/i)).toBeVisible()
    await expect(page.getByText(/Placeholder until phase 2/i)).toHaveCount(0)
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

    // Import Analytic Studio sample via Review summary modal
    await page.getByRole('button', { name: /Import Studio/i }).click()
    await expect(page.getByText(/Studio Import & Export/i)).toBeVisible()
    await page.getByRole('button', { name: /Analytic sample/i }).click()
    await expect(page.getByText(/Preview:/i)).toBeVisible()
    await page.getByRole('button', { name: /Review & Add/i }).click()
    await expect(page.getByText(/Import Analytic Studio/i)).toBeVisible()
    await page.getByRole('button', { name: /^Save changes$/i }).click()

    // Verify bottom Navbar is completely hidden inside Studio
    await expect(page.getByRole('navigation')).toHaveCount(0)

    // Switch from Read-only Form View into Edit Mode -> add custom Jar -> Trinket -> Qubit via unified bottom sheets
    await page.getByRole('button', { name: /Edit Mode/i }).click()
    await page.getByRole('button', { name: /^Add jar$/i }).click()
    await page.getByPlaceholder(/e\.g\. Health, Work, Home/i).fill('Projects')

    await page.getByRole('button', { name: /Add first trinket/i }).click()
    await page.getByRole('button', { name: /Add qubit to New trinket/i }).click()
    await expect(page.getByRole('region', { name: /Qubit/i })).toBeVisible()
    await expect(page.getByText(/Conditional display/i)).toBeVisible()
    await assertNoHorizontalOverflow(page, 'Studio Qubit Sheet')

    // Review & Save Studio batch draft via top Edit toolbar Save button
    await page.getByRole('button', { name: /^Save\s*\(/i }).click()
    await expect(page.getByText(/Save studio changes/i)).toBeVisible()
    await page.getByRole('button', { name: /^Save changes$/i }).click()

    // Verify Libraries tab keeps Words protected (Add New Library visible only in Edit Mode)
    await page.getByRole('button', { name: /^Libraries/i }).click()
    await expect(page.getByRole('tab', { name: /Words/i })).toBeVisible()
    await expect(page.getByRole('button', { name: /Add New Library/i })).toHaveCount(0)
    await page.getByRole('button', { name: /Edit Mode/i }).click()
    await expect(page.getByRole('button', { name: /Add New Library/i })).toBeVisible()

    // Return to Home Jar App-Icon Grid
    await page.locator('button[data-icon-id="back_arrow"]').first().click()
    await expect(page.getByRole('button', { name: /Projects/i })).toBeVisible()
    await assertNoHorizontalOverflow(page, 'Home Jar Grid')

    // Open Projects Jar Pop-Up Modal -> open New trinket EntryModal -> verify core-field blocking & save
    await page.getByRole('button', { name: /Projects/i }).click()
    await expect(page.getByRole('dialog', { name: /Projects jar modal/i })).toBeVisible()
    await page.getByRole('button', { name: /New trinket/i }).click()
    await expect(page.getByRole('dialog', { name: /New trinket entry modal/i })).toBeVisible()
    await page.getByRole('button', { name: /^Save$/i }).click()
    await expect(page.getByText(/Please fill core field/i)).toBeVisible()
    await page.getByRole('button', { name: /Question 1/i }).click()
    await page.getByRole('button', { name: /^Save$/i }).click()
    await expect(page.getByText(/Entry saved/i)).toBeVisible()

    // Close JarModal via bottom Exit button
    await page.getByRole('button', { name: /^Exit$/i }).click()

    // Verify Settings Day & time (dayStartsAt + Day Review 24/7) + Media Storage & Trash card
    await page.getByRole('button', { name: 'Profile' }).click()
    await page.getByRole('button', { name: /^Settings$/i }).click()
    await expect(page.getByText(/Day starts at/i).first()).toBeVisible()
    await expect(page.getByText(/Media Storage & Trash/i)).toBeVisible()
    await page.getByLabel(/Open 24\/7/i).check()
    await assertNoHorizontalOverflow(page, 'Settings screen')
  })

  test('3. Quick Capture -> Post-Save Label -> Inbox Banner -> Structuring -> Entry Draft Resume & Backup Data Card', async ({
    page,
  }) => {
    await page.goto('/')
    await expect(page.getByText(/Start your Studio/i)).toBeVisible({ timeout: 15_000 })

    // Create 1 Jar + 1 Trinket + 1 Text Qubit quickly so Inbox structuring has a target
    await page.getByRole('button', { name: /^Create in Studio$/i }).click()
    await page.getByRole('button', { name: /Edit Mode/i }).click()
    await page.getByRole('button', { name: /^New Jar$/i }).click()
    await page.getByPlaceholder(/e\.g\. Health, Work, Home/i).fill('Journal')
    await page.getByRole('button', { name: /Add first trinket/i }).click()
    await page.getByRole('button', { name: /^Save\s*\(/i }).click()
    await page.getByRole('button', { name: /^Save changes$/i }).click()
    await page.getByRole('button', { name: /^Back$/i }).click()
    await expect(page.getByRole('button', { name: /Journal/i })).toBeVisible()

    // Tap Home CharacterStage (since floating button only appears on non-Home screens) -> Type -> Save straight to Inbox -> Label -> Later
    await page.locator('[data-character-id]').first().click()
    await expect(page.getByRole('menu')).toBeVisible({ timeout: 5000 })
    await page.getByRole('menuitem', { name: 'Type' }).click()
    await page.getByLabel('Quick capture text').fill('Quiet sunset walk along the canal')
    await page.getByRole('button', { name: /Save capture/i }).click()
    await expect(page.getByText(/Saved to Inbox/i)).toBeVisible()
    await page.getByLabel('Capture label').fill('Canal walk')
    await page.getByRole('button', { name: /^Later$/i }).click()

    // Home Inbox banner reflects 1 waiting item -> open Inbox -> tap capture
    await expect(page.getByText(/1 item waiting in Inbox/i)).toBeVisible()
    await page.getByText(/1 item waiting in Inbox/i).click()
    await expect(page.getByText('Canal walk')).toBeVisible()
    await assertNoHorizontalOverflow(page, 'Inbox screen')
    await page.getByText('Canal walk').click()
    await expect(page.getByRole('button', { name: /Back to Inbox/i })).toBeVisible()
    await assertNoHorizontalOverflow(page, 'Capture Structuring modal')

    // WordRangeSelector two-tap span inside Review capture modal -> File as -> Save draft -> Resume from Inbox & Save
    const reviewModal = page.getByRole('dialog', { name: /Review capture/i })
    await expect(reviewModal).toBeVisible()
    await reviewModal.getByRole('button', { name: 'sunset', exact: true }).click()
    await reviewModal.getByRole('button', { name: 'walk', exact: true }).click()
    await expect(reviewModal.getByText(/Selected:.*sunset walk/i)).toBeVisible()
    await reviewModal.getByRole('button', { name: /^File as$/i }).click()
    await reviewModal.getByRole('button', { name: /^Open entry$/i }).click()
    await expect(page.getByRole('dialog').last()).toBeVisible()
    await page.getByRole('button', { name: /^Save draft$/i }).click()

    await reviewModal.getByRole('button', { name: /Back to Inbox/i }).click()
    await expect(page.getByText(/Saved Entry Drafts/i)).toBeVisible()
    await page.getByRole('button', { name: /Unfinished entry/i }).click()
    await expect(page.getByRole('dialog').last()).toBeVisible()
    await page.getByRole('button', { name: /^Save$/i }).click()
    await expect(page.getByText(/Saved Entry Drafts/i)).toHaveCount(0)
    await page.getByRole('button', { name: /^Filed$/i }).click()
    await expect(page.getByText('Canal walk')).toBeVisible()
    await page.getByRole('button', { name: /^Back$/i }).click()

    // Verify BackupDataCard & Data Health Check on Profile
    await page.getByRole('button', { name: 'Profile' }).click()
    await page.getByRole('button', { name: /^Health$/i }).click()
    await expect(page.getByRole('dialog', { name: /Data Health Check/i })).toBeVisible()
    await assertNoHorizontalOverflow(page, 'Data Health modal')
  })
})
