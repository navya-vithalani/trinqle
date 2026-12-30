import { test, expect } from '@playwright/test'
import { assertNoHorizontalOverflow, completeOnboarding } from './helpers'

test.describe('Chapters, Cycle & Analytics E2E (390x844)', () => {
  test('7. Cycle tracking, Insights generation + Explore, and Storybook Builder/Viewer via Demo Data', async ({
    page,
  }) => {
    test.setTimeout(90_000)
    await page.goto('/')
    await completeOnboarding(page, 'today')

    // Enable Cycle tracking + unlock Developer Tools to seed synthetic multi-chapter data
    await page.getByRole('button', { name: 'Profile' }).click()
    await page.getByRole('button', { name: /^Settings$/i }).click()

    await page.getByRole('switch', { name: /Cycle Tracking/i }).click()
    await page.getByRole('button', { name: /I understand/i }).click()
    await expect(page.getByText(/Cycle tracking enabled/i)).toBeVisible()

    const versionBtn = page.getByRole('button', { name: /Trinqle v3\./i })
    await versionBtn.scrollIntoViewIfNeeded()
    for (let i = 0; i < 7; i++) {
      await versionBtn.click()
    }
    await expect(page.getByRole('button', { name: /Seed demo data/i })).toBeVisible()
    await page.getByRole('button', { name: /Seed demo data/i }).click()

    // Seed reloads page after ~1.2s onto Home with Seeded Studio
    await expect(page.getByText(/Seeded Studio/i).first()).toBeVisible({ timeout: 25_000 })
    await expect(page.getByRole('navigation')).toBeVisible({ timeout: 10_000 })

    // Home -> Cycle banner -> CyclePopupModal -> CycleScreen
    const cycleBanner = page.getByRole('button', { name: /Cycle status banner/i }).first()
    if ((await cycleBanner.count()) > 0) {
      await cycleBanner.click()
      const openCyclePageBtn = page.getByRole('button', { name: /Open Cycle page/i })
      await expect(openCyclePageBtn).toBeVisible({ timeout: 5_000 })
      await openCyclePageBtn.click()
      await expect(page.getByRole('heading', { name: /^Cycle$/i })).toBeVisible()
      await assertNoHorizontalOverflow(page, 'CycleScreen')
      await page.getByRole('button', { name: /^Back$/i }).click()
    }

    // Insights tab -> Generate -> Open Explore
    await page.getByRole('button', { name: 'Insights' }).click()
    await page.getByRole('button', { name: /^Generate$/i }).click()
    await expect(page.getByRole('button', { name: /^Generate$/i })).toBeEnabled({ timeout: 20_000 })
    await assertNoHorizontalOverflow(page, 'Insights screen after Generate')

    await page.getByRole('button', { name: /Open Explore/i }).click()
    await expect(page.getByRole('heading', { name: /^Explore$/i })).toBeVisible()
    await assertNoHorizontalOverflow(page, 'ExploreScreen')
    const scatterBtn = page.getByRole('button', { name: /^Scatter$/i })
    await expect(scatterBtn).toBeDisabled()
    const factorCombo = page.getByRole('combobox', { name: /Compare with/i })
    await expect(factorCombo).toBeVisible()
    await factorCombo.click()
    const factorOpts = page.getByRole('option')
    if ((await factorOpts.count()) > 1) {
      await factorOpts.nth(1).click()
      await expect(scatterBtn).toBeEnabled()
      await scatterBtn.click()
      await page.getByRole('button', { name: /^Line$/i }).click()
    } else {
      await factorCombo.click()
    }
    await page.getByRole('button', { name: /^Back$/i }).click()

    // Home -> Chapter strip / Chapter details -> Storybook Builder -> Preview Storybook
    await page.getByRole('button', { name: 'Home' }).click()
    const chapterStrip = page.locator('[aria-label^="Chapter strip:"]').first()
    const detailsBtn = page.getByRole('button', { name: /Chapter details/i }).first()
    if ((await chapterStrip.count()) > 0) {
      await chapterStrip.click()
    } else {
      await detailsBtn.click()
    }
    await page.getByRole('button', { name: /Open Storybook Builder/i }).click()
    await expect(page.getByRole('dialog', { name: /Storybook Builder/i })).toBeVisible()
    await assertNoHorizontalOverflow(page, 'StorybookBuilderModal')
    await page.getByRole('button', { name: /Preview Storybook/i }).click()
    const storybookViewer = page.getByRole('dialog', { name: /Storybook viewer/i })
    await expect(storybookViewer).toBeVisible({ timeout: 15_000 })
    await expect(storybookViewer.getByText(/Cover/i).first()).toBeVisible()
  })

  test('8. Closing Ceremony freeze + Forced Next Chapter Practice break on overdue open chapter', async ({
    page,
  }) => {
    await page.goto('/')
    await completeOnboarding(page, 'today')

    // Backdate the open chapter so it is overdue & ceremonyTime is due immediately
    await page.evaluate(async () => {
      await new Promise<void>((resolve, reject) => {
        const req = indexedDB.open('trinqle-v3')
        req.onerror = () => reject(req.error)
        req.onsuccess = () => {
          const db = req.result
          const tx = db.transaction(['chapters', 'settings'], 'readwrite')
          const chStore = tx.objectStore('chapters')
          const getAll = chStore.getAll()
          getAll.onsuccess = () => {
            const chapters = getAll.result as Array<Record<string, unknown>>
            const open = chapters.find((c) => c.status === 'open')
            if (open) {
              const now = new Date()
              const start = new Date(now.getTime() - 25 * 86400000)
              const end = new Date(now.getTime() - 2 * 86400000)
              const fmt = (d: Date) =>
                `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
                  d.getDate()
                ).padStart(2, '0')}`
              chStore.put({
                ...open,
                title: 'Closing Test Chapter',
                startDate: fmt(start),
                plannedEndDate: fmt(end),
              })
            }
          }
          tx.objectStore('settings').put({ key: 'ceremonyTime', value: '00:00' })
          tx.oncomplete = () => {
            db.close()
            resolve()
          }
          tx.onerror = () => reject(tx.error)
        }
      })
    })

    await page.reload()
    const ceremonyDialog = page.getByRole('dialog', { name: /Closing Ceremony/i })
    await expect(ceremonyDialog).toBeVisible({ timeout: 15_000 })
    await assertNoHorizontalOverflow(page, 'Closing Ceremony')

    // Advance to closing quote & freeze chapter
    const nextStepBtn = ceremonyDialog.getByRole('button', { name: /Close anyway|Continue/i }).first()
    await nextStepBtn.click()
    await ceremonyDialog.getByPlaceholder(/One line looking back/i).fill('Quiet persistence.')
    await ceremonyDialog.getByRole('button', { name: /Close & Freeze Chapter/i }).click()

    await expect(ceremonyDialog.getByText(/Closing Test Chapter frozen!/i)).toBeVisible({
      timeout: 15_000,
    })

    // Open forced Next Chapter form & take an explicit Practice Mode break
    await expect(
      ceremonyDialog.getByRole('button', { name: /Take a break in Practice Mode/i })
    ).toBeVisible({ timeout: 10_000 })
    await ceremonyDialog.getByRole('button', { name: /Take a break in Practice Mode/i }).click()
    await expect(ceremonyDialog).toHaveCount(0, { timeout: 10_000 })
    await expect(page.getByRole('button', { name: /Practice Mode/i }).first()).toBeVisible({
      timeout: 10_000,
    })
  })
})
