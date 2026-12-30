import path from 'node:path'
import { test, expect } from '@playwright/test'
import {
  assertNoHorizontalOverflow,
  completeOnboarding,
  importStarterStudioFromHome,
  selectInlineDropdownOption,
} from './helpers'

test.describe('Data Backup & Security E2E (390x844)', () => {
  test('5. Backup ZIP v7 export -> Delete all data -> Onboarding ZIP restore round-trip', async ({
    page,
  }, testInfo) => {
    await page.goto('/')
    await completeOnboarding(page, 'practice')
    await importStarterStudioFromHome(page)
    await expect(page.getByRole('button', { name: /Daily Pulse/i }).first()).toBeVisible()

    // Export Data backup ZIP from Profile
    await page.getByRole('button', { name: 'Profile' }).click()
    const downloadPromise = page.waitForEvent('download')
    await page.getByRole('button', { name: /Data backup/i }).click()
    const download = await downloadPromise
    const zipPath = path.join(testInfo.outputDir, download.suggestedFilename() || 'backup.zip')
    await download.saveAs(zipPath)
    expect(download.suggestedFilename()).toContain('.zip')

    // Erase all local data
    await page.getByRole('button', { name: /Delete all data/i }).click()
    const deleteDialog = page.getByRole('dialog', { name: /Delete all data/i })
    await expect(deleteDialog).toBeVisible()
    await deleteDialog.getByLabel(/Type DELETE to confirm/i).fill('DELETE')
    await deleteDialog.getByRole('button', { name: /Erase everything/i }).click()

    // App resets to Onboarding -> navigate to Studio step and restore ZIP
    const onboardingDialog = page.getByRole('dialog', { name: /Welcome to Trinqle/i })
    await expect(onboardingDialog).toBeVisible({ timeout: 15_000 })
    for (let i = 0; i < 4; i++) {
      await onboardingDialog.getByRole('button', { name: /^Next$/i }).click()
    }

    const restoreInput = onboardingDialog.locator('input[type="file"][accept*=".zip"]')
    await restoreInput.setInputFiles(zipPath)
    await expect(onboardingDialog).toHaveCount(0, { timeout: 15_000 })

    // Restored Starter Studio Jar is present again on Home
    await expect(page.getByRole('button', { name: /Daily Pulse/i }).first()).toBeVisible({
      timeout: 15_000,
    })
  })

  test('6. Privacy PIN Lock, immediate lock on reload, wrong-PIN feedback & Keypad unlock', async ({
    page,
  }) => {
    await page.goto('/')
    await completeOnboarding(page, 'practice')

    await page.getByRole('button', { name: 'Profile' }).click()
    await page.getByRole('button', { name: /^Settings$/i }).click()

    await page.getByRole('button', { name: /Set PIN/i }).click()
    await page.getByLabel('New PIN', { exact: true }).fill('1357')
    await page.getByLabel('Confirm new PIN', { exact: true }).fill('1357')
    await page.getByRole('button', { name: /^Save$/i }).click()
    await expect(page.getByText(/PIN enabled/i)).toBeVisible()

    // Configure lock timer to Immediately (0) & save recovery question
    const privacySection = page.locator('section', { hasText: 'Privacy lock' })
    await selectInlineDropdownOption(page, privacySection, /Lock timing/i, /^Immediately$/i)
    await privacySection.getByLabel('Current PIN to update recovery').fill('1357')
    await privacySection.getByLabel('Recovery question').fill('Favorite tea')
    await privacySection.getByLabel('Recovery answer setup').fill('matcha')
    await privacySection.getByRole('button', { name: /Save recovery/i }).click()
    await expect(page.getByText(/Recovery question saved/i)).toBeVisible()

    // Reload -> PinLockScreen keypad must block access until unlocked
    await page.reload()
    const keypad = page.getByRole('group', { name: 'PIN keypad' })
    await expect(keypad).toBeVisible({ timeout: 15_000 })
    await assertNoHorizontalOverflow(page, 'PinLockScreen')

    // Wrong PIN -> shows error
    for (const d of ['Digit 9', 'Digit 9', 'Digit 9', 'Digit 9']) {
      await keypad.getByRole('button', { name: d }).click()
    }
    await page.getByRole('button', { name: /^Unlock$/i }).click()
    await expect(page.getByText(/That PIN did not match/i)).toBeVisible()

    // Valid PIN -> unlocks to Home
    for (const d of ['Digit 1', 'Digit 3', 'Digit 5', 'Digit 7']) {
      await keypad.getByRole('button', { name: d }).click()
    }
    await page.getByRole('button', { name: /^Unlock$/i }).click()
    await expect(keypad).toHaveCount(0, { timeout: 10_000 })
    await expect(page.getByRole('button', { name: 'Home' })).toBeVisible()
  })
})
