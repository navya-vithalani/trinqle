import { expect, type Locator, type Page } from '@playwright/test'

export async function assertNoHorizontalOverflow(page: Page, contextLabel: string) {
  const { scrollWidth, clientWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }))
  expect(
    scrollWidth,
    `${contextLabel}: expected scrollWidth (${scrollWidth}) <= clientWidth (${clientWidth})`
  ).toBeLessThanOrEqual(clientWidth + 1)
}

export async function completeOnboarding(page: Page, mode: 'practice' | 'today' = 'practice') {
  const dialog = page.getByRole('dialog', { name: /Welcome to Trinqle/i })
  await expect(dialog).toBeVisible({ timeout: 15_000 })
  for (let i = 0; i < 5; i++) {
    await dialog.getByRole('button', { name: /^Next$/i }).click()
  }
  if (mode === 'practice') {
    await dialog.getByRole('button', { name: /Schedule start/i }).click()
  } else {
    await dialog.getByRole('button', { name: /Start today/i }).click()
  }
  await dialog.getByRole('button', { name: /^Done$/i }).click()
  await expect(dialog).toHaveCount(0)
}

export async function importStarterStudioFromHome(
  page: Page,
  options?: { returnToHome?: boolean }
) {
  await expect(page.getByText(/Start your Studio/i)).toBeVisible({ timeout: 15_000 })
  await page.getByRole('button', { name: /Import Studio/i }).click()
  await page.getByRole('button', { name: /Starter Studio/i }).click()
  await page.getByRole('button', { name: /Review & Add/i }).click()
  await page.getByRole('button', { name: /^Save changes$/i }).click()
  await expect(page.getByRole('dialog', { name: /Import or export Studio/i })).toHaveCount(0)
  if (options?.returnToHome !== false) {
    await page.locator('button[data-icon-id="back_arrow"]').first().click()
  }
}

export async function selectInlineDropdownOption(
  page: Page,
  scope: Page | Locator,
  label: RegExp | string,
  optionLabel: RegExp | string
) {
  await scope.getByRole('combobox', { name: label }).click()
  await page.getByRole('option', { name: optionLabel }).click()
}
