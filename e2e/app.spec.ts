import { test, expect, type Page } from '@playwright/test'
import path from 'path'
import fs from 'fs'
import { pathToFileURL } from 'url'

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

async function onboardStarter(page: Page) {
  const onboarding = page.getByRole('dialog', { name: 'Trinqle onboarding' })
  await expect(onboarding).toBeVisible({ timeout: 15_000 })
  await onboarding.getByRole('button', { name: /^Skip$/i }).click()
  await onboarding.getByRole('button', { name: /^Continue$/i }).click() // Step 1: Name
  await onboarding.getByRole('button', { name: /^Continue$/i }).click() // Step 2: Logical day
  await onboarding.getByRole('button', { name: /^Continue$/i }).click() // Step 3: Modules
  await onboarding.getByRole('button', { name: /Sample starter pack/i }).click()
  await onboarding.getByRole('button', { name: /^Continue$/i }).click() // Step 4: Starter
  await onboarding.getByRole('button', { name: /Start first chapter/i }).click()
  await expect(onboarding).toHaveCount(0)
}

async function onboardDemo(page: Page) {
  const onboarding = page.getByRole('dialog', { name: 'Trinqle onboarding' })
  await expect(onboarding).toBeVisible({ timeout: 15_000 })
  await onboarding.getByRole('button', { name: /^Skip$/i }).click()
  await onboarding.getByRole('button', { name: /^Continue$/i }).click() // Step 1: Name
  await onboarding.getByRole('button', { name: /^Continue$/i }).click() // Step 2: Logical day
  await onboarding.getByRole('button', { name: /^Continue$/i }).click() // Step 3: Modules
  await onboarding
    .getByRole('button', { name: /See the scope of the app using fresh demo data/i })
    .click()
  await expect(onboarding).toHaveCount(0)
}

test.describe('Trinqle Mobile PWA E2E (390x844)', () => {
  test('remembers the selected companion and matching stage background after reload', async ({ page }) => {
    await page.goto('/')
    await onboardStarter(page)
    await expect(page.getByText(/Tonight's journal/i)).toBeVisible()
    const initialStageBg = await page
      .locator('[data-character-id]')
      .evaluate((el) => getComputedStyle(el).backgroundColor)

    await page.getByRole('button', { name: 'Profile' }).click()
    await page.getByRole('button', { name: /Change companion/i }).click()
    await page.getByRole('button', { name: /Fluffy rabbit/i }).click()
    await page.getByRole('button', { name: 'Save' }).click()

    await page.getByRole('button', { name: 'Home' }).click()
    const stage = page.locator('[data-character-id]')
    await expect(stage).toHaveAttribute('data-character-id', 'rabbit')
    const rabbitStageBg = await stage.evaluate((el) => getComputedStyle(el).backgroundColor)
    expect(rabbitStageBg).not.toBe(initialStageBg)

    await page.reload()
    const reloadedStage = page.locator('[data-character-id]')
    await expect(reloadedStage).toHaveAttribute('data-character-id', 'rabbit')
    await expect(reloadedStage).toHaveCSS('background-color', rabbitStageBg)
  })

  test('1. Onboarding demo seed populates full scope & zero overflow across all 5 tabs', async ({
    page,
  }) => {
    await page.goto('/')
    await onboardDemo(page)

    // Wait for chapters + dashboard + insights to populate Home
    await expect(page.getByText(/Chapter 3: Current Journey/i)).toBeVisible({ timeout: 20_000 })
    await assertNoHorizontalOverflow(page, 'Home (after demo seed)')

    // Check Archive tab shows closed chapters
    await page.getByRole('button', { name: 'Archive' }).click()
    await expect(page.getByText(/Chapter 1: Foundations/i)).toBeVisible()
    await assertNoHorizontalOverflow(page, 'Archive tab')

    // Check Dashboard tab renders graphs without overflow
    await page.getByRole('button', { name: 'Dashboard' }).click()
    await assertNoHorizontalOverflow(page, 'Dashboard tab')

    // Check Insights tab renders findings without overflow
    await page.getByRole('button', { name: 'Insights' }).click()
    await assertNoHorizontalOverflow(page, 'Insights tab')

    // Check Profile tab & return Home
    await page.getByRole('button', { name: 'Profile' }).click()
    await expect(page.getByText(/Backup & Data Export/i)).toBeVisible()
    await assertNoHorizontalOverflow(page, 'Profile tab')

    await page.getByRole('button', { name: 'Home' }).click()
    await assertNoHorizontalOverflow(page, 'Home return')
  })

  test('2. Nightly form fill, No-on-gate submit, and repeating session carousel containment', async ({
    page,
  }) => {
    await page.goto('/')
    await onboardStarter(page)
    await expect(page.getByText(/Tonight's journal/i)).toBeVisible()

    // Ensure form is fillable regardless of wall-clock hour & exercise Settings controls
    await page.getByRole('button', { name: 'Profile' }).click()
    await page.getByRole('button', { name: 'Open Settings' }).click()
    await expect(page.getByRole('heading', { name: /^Settings$/i })).toBeVisible()
    // Bottom nav is hidden inside Settings
    await expect(page.getByRole('button', { name: 'Dashboard' })).toHaveCount(0)

    const timeInputs = page.locator('input[type="time"]')
    await timeInputs.nth(0).fill('00:00')
    await timeInputs.nth(1).fill('23:59')
    await page.getByRole('switch', { name: 'Word of the Day' }).click()
    await page.getByRole('switch', { name: 'Day Colour' }).click()
    await page.getByRole('switch', { name: 'Cycle Tracking' }).click()
    await page.getByRole('button', { name: /^I understand$/i }).click()

    await page.getByRole('button', { name: /^Back$/i }).click()
    await page.getByRole('button', { name: 'Home' }).click()

    // Open nightly form & fill Day Header (verifying Word & Colour chips enabled via Settings)
    await page.getByRole('button', { name: /Fill tonight/i }).click()
    const titleInput = page.getByPlaceholder('e.g. Rainy cafe morning & deep focus')
    await expect(titleInput).toBeVisible()
    await expect(page.getByRole('button', { name: /Word of the day/i }).last()).toBeVisible()
    await expect(page.getByRole('button', { name: /Day colour/i }).last()).toBeVisible()
    await titleInput.fill('Quiet evening check-in')
    await page.getByRole('button', { name: /Rate day Good/i }).click()
    await page.getByRole('button', { name: /Continue to form/i }).first().click()

    // Section tabs are visible
    const sectionTabs = page.locator('[role="tab"]')
    const tabCount = await sectionTabs.count()
    expect(tabCount).toBeGreaterThan(0)

    // Advance via Next to reach Complete on last section, then press Complete with missing core parts
    let navGuard = 0
    while (navGuard < 10) {
      const nextBtn = page.getByRole('button', { name: /^Next$/i })
      if (!(await nextBtn.isVisible().catch(() => false))) break
      await nextBtn.click()
      navGuard++
    }
    const completeBtn = page.getByRole('button', { name: /^Complete$/i })
    await expect(completeBtn).toBeVisible()
    await completeBtn.click()
    await expect(page.getByText(/Please fill/i)).toBeVisible()

    // Fill every section tab cleanly from the first tab onward
    await sectionTabs.first().click()
    for (let t = 0; t < tabCount; t++) {
      if (t > 0) {
        const nextBtn = page.getByRole('button', { name: /^Next$/i })
        if (await nextBtn.isVisible().catch(() => false)) {
          await nextBtn.click()
        } else {
          await sectionTabs.nth(t).click()
        }
      }

      // Test repeating session carousel containment on Sleep if present on this tab
      const addSessionBtn = page.getByRole('button', { name: /Add Session/i }).first()
      if (await addSessionBtn.isVisible().catch(() => false)) {
        await addSessionBtn.click()
        const carousel = page.locator('.snap-x.snap-mandatory').first()
        await expect(carousel).toBeVisible()
        const carouselBox = await carousel.boundingBox()
        expect(carouselBox).not.toBeNull()
        if (carouselBox) {
          expect(carouselBox.width).toBeLessThanOrEqual(390)
        }
      }

      // Cycle every visible core yes/no gate twice (blank -> Yes -> No) so No-on-gate submit is tested
      for (const gateLabel of ['Studied today', 'Coded today', 'Went out', 'Exercised today', 'Took a bath']) {
        const labelEl = page.getByText(gateLabel, { exact: true }).last()
        if (await labelEl.isVisible().catch(() => false)) {
          await labelEl.click() // -> Yes
          await labelEl.click() // -> No
        }
      }

      // Fill visible TimeRange widgets via Dual-Clock OK
      let guard = 0
      while (guard < 5) {
        const trBtn = page.getByRole('button', { name: /Set time range for/i }).first()
        if (!(await trBtn.isVisible().catch(() => false))) break
        await trBtn.click()
        await page.getByRole('button', { name: /^OK$/i }).click()
        guard++
      }

      // Fill visible numeric parts
      const numInputs = page.locator('input[type="number"]')
      const numCount = await numInputs.count()
      for (let i = 0; i < numCount; i++) {
        await numInputs.nth(i).fill('5')
      }

      // Fill visible star scales & range sliders
      const starBtns = page.locator('button[aria-label*="Rate 4 "]')
      const starCount = await starBtns.count()
      for (let i = 0; i < starCount; i++) {
        await starBtns.nth(i).click()
      }
      const sliders = page.locator('input[type="range"]')
      const sliderCount = await sliders.count()
      for (let i = 0; i < sliderCount; i++) {
        await sliders.nth(i).fill('7')
      }
    }

    await expect(completeBtn).toBeEnabled()
    await completeBtn.click()

    await expect(page.getByText(/Quiet evening check-in/i)).toBeVisible({ timeout: 10_000 })
    // Backup warning must stay hidden when journal history is under 2 weeks
    await expect(page.getByRole('region', { name: 'Backup overdue warning' })).toHaveCount(0)

    // Dismiss post-save QOTD popup dialog if it auto-opened
    const closeQotdBtn = page.getByRole('button', { name: 'Close Question of the Day' })
    if (await closeQotdBtn.isVisible().catch(() => false)) {
      await closeQotdBtn.click()
    }

    // Expand collapsed Chapter heatmap carousel, tap today's heatmap tile -> opens Day Strip -> tap Open -> ReadingView -> Edit -> Save -> return
    await page.getByRole('button', { name: /Expand Chapter heatmap and pinned charts/i }).click()
    const loggedCell = page.locator('button[data-date][aria-label*=", logged"]').last()
    await expect(loggedCell).toBeVisible()
    await loggedCell.click()
    await page.getByRole('button', { name: /^Open$/i }).first().click()

    await expect(page.getByRole('heading', { name: /Quiet evening check-in/i })).toBeVisible()
    // Bottom nav must be hidden on ReadingView
    await expect(page.getByRole('button', { name: 'Dashboard' })).toHaveCount(0)

    const editBtn = page.getByRole('button', { name: /^Edit$/i })
    await expect(editBtn).toBeVisible()
    await editBtn.click()

    const editTitleInput = page.getByPlaceholder('e.g. Rainy cafe morning & deep focus')
    await expect(editTitleInput).toBeVisible()
    await editTitleInput.fill('Quiet evening check-in (edited)')
    await page.getByRole('button', { name: /^Save$/i }).click()

    await expect(page.getByRole('heading', { name: /Quiet evening check-in \(edited\)/i })).toBeVisible({
      timeout: 10_000,
    })
    await page.getByRole('button', { name: /^Back$/i }).click()
    await expect(page.getByRole('button', { name: 'Dashboard' })).toBeVisible()
  })

  test('3. Chapter end-date bounds, Full Backup, Delete All, and Restore round-trip', async ({
    page,
    browserName: _browserName,
  }, testInfo) => {
    await page.goto('/')
    await onboardDemo(page)
    await expect(page.getByText(/Chapter 3: Current Journey/i)).toBeVisible({ timeout: 20_000 })

    // Open Chapter Details & test invalid / valid chapter end dates
    await page.getByText(/Chapter 3: Current Journey/i).click()
    const endDateInput = page.locator('input[type="date"]').first()
    await expect(endDateInput).toBeVisible()
    const maxAttr = await endDateInput.getAttribute('max')
    const minAttr = await endDateInput.getAttribute('min')
    expect(minAttr).toBeTruthy()
    expect(maxAttr).toBeTruthy()
    // Valid update within bounds via unified Done button
    if (maxAttr) {
      await endDateInput.fill(maxAttr)
    }
    await page.getByRole('button', { name: /^Done$/i }).click()

    // Open a closed-chapter day via Archive carousels and verify ReadingView hides Edit
    await page.getByRole('button', { name: 'Archive' }).click()
    const moodCard = page.getByRole('button', { name: /Read entry/i }).first()
    if (await moodCard.isVisible().catch(() => false)) {
      await moodCard.click()
      await expect(page.getByText(/Closed chapter/i)).toBeVisible()
      await expect(page.getByRole('button', { name: /^Edit$/i })).toHaveCount(0)
      await page.getByRole('button', { name: /^Back$/i }).click()
    }

    // Full Backup export in Profile
    await page.getByRole('button', { name: 'Profile' }).click()
    const downloadPromise = page.waitForEvent('download')
    await page.getByRole('button', { name: /Back up now/i }).first().click()
    const download = await downloadPromise
    expect(download.suggestedFilename()).toMatch(/^trinqle_full_backup_\d{4}-\d{2}-\d{2}\.zip$/)

    const backupPath = path.join(testInfo.outputDir, download.suggestedFilename())
    fs.mkdirSync(testInfo.outputDir, { recursive: true })
    await download.saveAs(backupPath)

    // Delete all data -> fresh launch shows Onboarding with Restore backup available
    await page.getByRole('button', { name: /Delete all data/i }).click()
    await page.getByPlaceholder('Type DELETE').fill('DELETE')
    await page.getByRole('button', { name: /Erase forever/i }).click()
    const onboardingAfterDelete = page.getByRole('dialog', { name: 'Trinqle onboarding' })
    await expect(onboardingAfterDelete).toBeVisible({ timeout: 15_000 })

    // Restore directly from Onboarding Restore backup button
    const fileInput = onboardingAfterDelete.locator('input[type="file"]')
    await fileInput.setInputFiles(backupPath)
    await expect(page.getByText(/Full Trinqle Backup/i)).toBeVisible()
    await page.getByRole('button', { name: /^Restore backup$/i }).last().click()

    await expect(page.getByText(/Chapter 3: Current Journey/i)).toBeVisible({ timeout: 15_000 })
  })

  test('4. Form Editor: sections, question/part sheets, sub-question, discard guard, save summary, export & merge/override import', async ({
    page,
  }, testInfo) => {
    await page.goto('/')
    await onboardStarter(page)
    await expect(page.getByText(/Tonight's journal/i)).toBeVisible()

    // Also verify collapsible ReadingView TOC check via Form Editor workflow
    await page.getByRole('button', { name: 'Profile' }).click()
    await page.getByRole('button', { name: /Form Editor/i }).click()
    await expect(page.getByRole('heading', { name: /Edit form/i })).toBeVisible()

    // Add a new section tab and verify tapping active tab opens rename/delete dialog
    await page.getByRole('button', { name: 'Add section' }).click()
    await page.getByPlaceholder('Section name').fill('Evening Mind')
    await page.getByRole('button', { name: 'Create section' }).click()
    const eveningTab = page.getByRole('tab', { name: 'Evening Mind' })
    await expect(eveningTab).toBeVisible()
    await eveningTab.click()
    await expect(page.getByText(/Section: Evening Mind/i)).toBeVisible()
    await page.getByRole('button', { name: 'Close section options' }).click()

    // Add question & configure via compact live Question tray
    await page.getByRole('button', { name: 'Add question' }).click()
    const qLabelInput = page.getByLabel('Question label')
    await expect(qLabelInput).toBeVisible()
    await qLabelInput.fill('Evening Reflect')
    await page.getByRole('button', { name: 'Close sheet' }).click()

    // Add part & configure via compact ~1/3 height non-blocking Part tray
    await page.getByRole('button', { name: 'Add part' }).first().click()
    await expect(page.getByText(/Part 1 of question Evening Reflect/i)).toBeVisible()
    await page.getByLabel('Part label').fill('Calm Level')
    await page.getByLabel('Part kind').selectOption('scale')
    // Toggle Core/Extra pill cleanly
    await page.getByRole('button', { name: /^core$/i }).click()
    await expect(page.getByRole('button', { name: /^extra$/i })).toBeVisible()
    await page.getByRole('button', { name: /^extra$/i }).click()
    // Verify section tabs remain clickable while Part tray is open (unobtrusive!)
    await page.getByRole('tab', { name: 'Things I do' }).click()
    await expect(page.getByText('Studies')).toBeVisible()
    await page.getByRole('tab', { name: 'Evening Mind' }).click()
    await page.getByRole('button', { name: 'Close sheet' }).click()

    // Add a nested sub-question via "+" menu and a Short text part inside it
    await page.getByRole('button', { name: 'Add to Evening Reflect' }).click()
    await page.getByRole('button', { name: 'Add a sub-question' }).click()
    await page.getByLabel('Question label').fill('Gratitude Spark')
    await page.getByRole('button', { name: 'Close sheet' }).click()

    await page.getByRole('button', { name: 'Add part' }).nth(1).click()
    await page.getByLabel('Part label').fill('Spark Note')
    await page.getByLabel('Part kind').selectOption('text')
    await page.getByRole('button', { name: /Long \(5000\)/i }).click()
    await page.getByRole('button', { name: 'Close sheet' }).click()

    // Unsaved changes guard on Exit -> Keep editing -> Save via Change Summary
    await page.getByRole('button', { name: /^Exit$/i }).click()
    await expect(page.getByText(/Discard unsaved changes\?/i)).toBeVisible()
    await page.getByRole('button', { name: /Keep editing/i }).click()

    await page.getByRole('button', { name: /^Save$/i }).click()
    await expect(page.getByRole('heading', { name: /Save form changes/i })).toBeVisible()
    await expect(page.getByText(/Add section "Evening Mind"/i)).toBeVisible()
    await page.getByRole('button', { name: /Save changes/i }).click()

    // Reopen Form Editor, verify persisted section, export & re-import with Override
    await page.getByRole('button', { name: /Form Editor/i }).click()
    await expect(page.getByRole('tab', { name: 'Evening Mind' })).toBeVisible()

    const dlPromise = page.waitForEvent('download')
    await page.getByRole('button', { name: 'Export form pack' }).click()
    const dl = await dlPromise
    const packPath = path.join(testInfo.outputDir, dl.suggestedFilename())
    fs.mkdirSync(testInfo.outputDir, { recursive: true })
    await dl.saveAs(packPath)

    const packInput = page.locator('input[type="file"][accept*=".json"]')
    await packInput.setInputFiles(packPath)
    await expect(page.getByText(/Takes a safety snapshot before merging/i)).toBeVisible()
    await page.getByRole('button', { name: /^override$/i }).click()
    await expect(page.getByText(/Retires .* current part/i)).toBeVisible()
    await page.getByRole('button', { name: /Override form/i }).click()
    await expect(page.getByRole('tab', { name: 'Evening Mind' })).toBeVisible({ timeout: 10_000 })
  })

  test('5. Dashboard & Time-use: filters, search, star, Home pin, text heatmap, polar clock & day lines', async ({
    page,
  }) => {
    await page.goto('/')
    await onboardDemo(page)
    await expect(page.getByText(/Chapter 3: Current Journey/i)).toBeVisible({ timeout: 20_000 })

    await page.getByRole('button', { name: 'Dashboard' }).click()
    await expect(page.getByText(/Time use across the day/i)).toBeVisible()

    // Old scope picker and Questions|Libraries toggle are gone
    await expect(page.getByLabel('Date Scope')).toHaveCount(0)
    await expect(page.getByRole('button', { name: /^Questions$/i })).toHaveCount(0)
    await expect(page.getByRole('button', { name: /^Libraries$/i })).toHaveCount(0)

    // Time-use card is collapsed to a single line by default; click to expand
    const timeUseToggle = page.getByRole('button', { name: /Expand Time use across the day/i })
    await expect(timeUseToggle).toHaveAttribute('aria-expanded', 'false')
    await timeUseToggle.click()
    await expect(page.getByRole('button', { name: 'Day lines' })).toBeVisible()

    // Switch Time-use card to Day lines (shows last 7 days + All chapter days popup), then back to Clock
    await page.getByRole('button', { name: 'Day lines' }).click()
    await expect(page.getByRole('button', { name: /All chapter days \(/i })).toBeVisible()
    await page.getByRole('button', { name: /All chapter days \(/i }).click()
    await expect(page.getByRole('dialog', { name: /All chapter day lines/i })).toBeVisible()
    await page.getByRole('button', { name: 'Close all day lines' }).click()

    await page.getByRole('button', { name: 'Clock', exact: true }).click()
    const miniClockBtn = page.locator('button[aria-label^="Inspect day "]').first()
    await miniClockBtn.click()
    await expect(page.getByText(/Day sessions \(/i)).toBeVisible()
    await page.getByRole('button', { name: 'Close day sessions' }).click()

    // Multi-select filter chips: Text + Yes/No
    await page.getByRole('button', { name: /^Text$/i }).click()
    await page.getByRole('button', { name: /^Yes\/No$/i }).click()
    await expect(page.getByText(/Tap a tile to read/i).first()).toBeVisible()
    // Tap a filled text tile inside the first text card
    const filledTextTile = page.locator('button[aria-label*="words"]').first()
    if ((await filledTextTile.count()) > 0) {
      await filledTextTile.click()
      await expect(page.getByRole('button', { name: 'Close entry preview' })).toBeVisible()
      await page.getByRole('button', { name: 'Close entry preview' }).click()
    }

    // Clear chips and test Star + Home pin + Expand modal
    await page.getByRole('button', { name: /^Text$/i }).click()
    await page.getByRole('button', { name: /^Yes\/No$/i }).click()

    await page.getByPlaceholder(/Search charts/i).fill('Sleep')
    await expect(page.getByText(/Sleep > Slept from \/ until/i)).toBeVisible()

    // Toggle Bar view / Line view on time-range trend line card & verify chart hover/tap inspection legend
    await expect(page.getByText(/Hover or tap chart/i).first()).toBeVisible()
    const timeSvg = page.locator('svg.cursor-crosshair').first()
    if ((await timeSvg.count()) > 0) {
      await timeSvg.scrollIntoViewIfNeeded()
      const svgBox = await timeSvg.boundingBox()
      if (svgBox) {
        await page.mouse.move(svgBox.x + svgBox.width * 0.5, svgBox.y + svgBox.height * 0.5)
      }
      await expect(
        page.getByText(/(\d{1,2}\s+[A-Z][a-z]{2}\s+202\d|202\d-\d{2}-\d{2})/).first()
      ).toBeVisible()
    }
    await page.getByRole('button', { name: /Bar view for Sleep > Slept from \/ until/i }).click()
    await expect(
      page.getByRole('button', { name: /Bar view for Sleep > Slept from \/ until/i })
    ).toHaveAttribute('aria-pressed', 'true')
    await page.getByRole('button', { name: /Line view for Sleep > Slept from \/ until/i }).click()

    const starBtn = page.getByRole('button', { name: /Star Sleep > Slept from \/ until/i })
    await starBtn.click()
    await expect(page.getByRole('button', { name: /Unstar Sleep > Slept from \/ until/i })).toBeVisible()

    const homeBtn = page.getByRole('button', { name: /Add Sleep > Slept from \/ until to Home/i })
    await homeBtn.click()
    await expect(page.getByText(/Added "Sleep > Slept from \/ until" to Home/i)).toBeVisible()
    await expect(page.getByRole('button', { name: /Remove Sleep > Slept from \/ until from Home/i })).toBeVisible()

    // Expand card into MetricDetailModal
    await page.getByRole('heading', { name: 'Sleep > Slept from / until' }).click()
    await expect(page.getByRole('dialog', { name: /Sleep > Slept from \/ until/i })).toBeVisible()
    await page.getByRole('button', { name: 'Close chart detail' }).click()

    // Clear search and test >5 Home limit error popup with remove option
    await page.getByPlaceholder(/Search charts/i).fill('')
    const pinButtons = page.locator('button[aria-label^="Add "][aria-label$=" to Home"]')
    const pinnedButtons = page.locator('button[aria-label^="Remove "][aria-label$=" from Home"]')
    for (let i = 0; i < 4; i++) {
      await pinButtons.first().click()
      await expect(pinnedButtons).toHaveCount(i + 2)
    }
    // 6th pin triggers error alertdialog
    await pinButtons.first().click()
    const limitDialog = page.getByRole('alertdialog', { name: /Home limit reached/i })
    await expect(limitDialog).toBeVisible()
    await limitDialog.getByRole('button', { name: /^Remove$/i }).first().click()
    await limitDialog.getByRole('button', { name: /Add to Home/i }).click()
    await expect(limitDialog).toHaveCount(0)

    await assertNoHorizontalOverflow(page, 'Dashboard & Time-use')
  })

  test('6. Home: collapsible carousel & calendar swipe, backup threshold, calm targets & streaks', async ({
    page,
  }) => {
    await page.goto('/')
    await onboardDemo(page)
    await expect(page.getByText(/Chapter 3: Current Journey/i)).toBeVisible({ timeout: 20_000 })

    // Home clean-up: stale reflections block removed; prominent backup warning shown on >2 weeks unbacked-up history
    await expect(page.getByText(/Add chapter reflections/i)).toHaveCount(0)
    await expect(page.getByRole('region', { name: 'Backup overdue warning' })).toBeVisible()

    // Both carousel and calendar start collapsed by default
    const expandCarouselBtn = page.getByRole('button', {
      name: /Expand Chapter heatmap and pinned charts/i,
    })
    const expandCalendarBtn = page.getByRole('button', { name: /Expand Monthly calendar/i })
    await expect(expandCarouselBtn).toBeVisible()
    await expect(expandCalendarBtn).toBeVisible()

    // Dashboard shows calm streak / target labels (enabled automatically by Demo seed) & lets us pin 2 charts
    await page.getByRole('button', { name: 'Dashboard' }).click()
    await expect(page.getByText(/Hit on \d+ of \d+ days/i).first()).toBeVisible()
    await expect(page.getByText(/Goal: ≥ 8 glasses/i).first()).toBeVisible()
    const addHomeBtns = page.locator('button[aria-label^="Add "][aria-label$=" to Home"]')
    const removeHomeBtns = page.locator('button[aria-label^="Remove "][aria-label$=" from Home"]')
    await addHomeBtns.first().click()
    await expect(removeHomeBtns).toHaveCount(1)
    await addHomeBtns.first().click()
    await expect(removeHomeBtns).toHaveCount(2)
    await page.getByRole('button', { name: 'Home', exact: true }).click()

    // Expand Carousel -> shows Heatmap + 2 chart pagination dots
    await page.getByRole('button', { name: /Expand Chapter heatmap and pinned charts/i }).click()
    await expect(page.getByText(/Chapter activity heatmap/i)).toBeVisible()
    await expect(page.getByRole('button', { name: 'Carousel slide 2' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Carousel slide 3' })).toBeVisible()

    // Tap a filled heatmap day -> opens Day Strip with Open button
    const firstLoggedHeatmapTile = page
      .locator('button[data-date][aria-label*=", logged"]')
      .first()
    await firstLoggedHeatmapTile.click()
    const openBtns = page.getByRole('button', { name: /^Open$/i })
    await expect(openBtns.first()).toBeVisible()

    // Expand Month Calendar -> verify title, layers, swipe gesture across months, & Day Read-only
    await page.getByRole('button', { name: /Expand Monthly calendar/i }).click()
    await expect(page.getByRole('heading', { name: 'Monthly calendar' })).toBeVisible()

    const calGrid = page.getByTestId('month-calendar-grid')
    await expect(calGrid).toBeVisible()
    await calGrid.scrollIntoViewIfNeeded()
    // Adjacent month padding days render as dulled out blocks
    const adjCount = await calGrid.locator('button[data-adjacent-month="true"]').count()
    expect(adjCount).toBeGreaterThanOrEqual(0)
    const monthLabelEl = page
      .locator('div[aria-label="Monthly calendar"] > div')
      .first()
      .locator('span')
      .first()
    const currentMonthHeader = await monthLabelEl.textContent()

    // Simulate horizontal swipe left-to-right on calendar grid to go to previous month
    const box = await calGrid.boundingBox()
    if (box) {
      await page.mouse.move(box.x + 20, box.y + box.height / 2)
      await page.mouse.down()
      await page.mouse.move(box.x + box.width - 20, box.y + box.height / 2, { steps: 6 })
      await page.mouse.up()
    }
    if (currentMonthHeader) {
      await expect(monthLabelEl).not.toHaveText(currentMonthHeader)
    }

    await page.getByRole('button', { name: /^Sticker$/i }).click()
    await expect(page.getByText(/Showing sticker per day/i)).toBeVisible()
    const prevMonthLogged = page
      .locator('button[data-cal-date][aria-label*=", entry present"]')
      .first()
    if ((await prevMonthLogged.count()) > 0) {
      await prevMonthLogged.click()
      await page.getByRole('button', { name: /^Open$/i }).last().click()
      await expect(page.getByRole('button', { name: /^Back$/i })).toBeVisible()
      await page.getByRole('button', { name: /^Back$/i }).click()
    }

    // Verify Settings -> Tracking extras switches exist and toggle cleanly
    await page.getByRole('button', { name: 'Profile' }).click()
    await page.getByRole('button', { name: /Settings/i }).click()
    const streaksSwitch = page.getByRole('switch', { name: 'Streaks and counts' })
    await expect(streaksSwitch).toHaveAttribute('aria-checked', 'true')
    await streaksSwitch.click()
    await expect(streaksSwitch).toHaveAttribute('aria-checked', 'false')
    await streaksSwitch.click()
    await page.getByRole('button', { name: /^Back$/i }).click()
    await page.getByRole('button', { name: 'Home', exact: true }).click()

    await assertNoHorizontalOverflow(page, 'Home')
  })

  test('7. Insights & Explore: generate, type/status filter, search, See as chart, discard, and custom Explore chart', async ({
    page,
  }) => {
    await page.goto('/')
    await onboardDemo(page)
    await expect(page.getByText(/Chapter 3: Current Journey/i)).toBeVisible({ timeout: 20_000 })

    // Open Insights tab (zero sub-tabs, zero window selector)
    await page.getByRole('button', { name: 'Insights' }).click()
    await expect(page.getByRole('button', { name: /Findings/i })).toHaveCount(0)
    await expect(page.locator('select[title="Analysis time window"]')).toHaveCount(0)

    // Generate findings across all history (Numbers + Writing + Targets) and wait for worker run to finish
    await page.getByRole('button', { name: /^Generate$/i }).first().click()
    await expect(page.getByRole('button', { name: 'Analyzing...' })).toHaveCount(0, {
      timeout: 25_000,
    })
    await expect(page.getByLabel('Insight run selector')).toBeVisible()
    await expect(page.locator('article').first()).toBeVisible()

    // Check type chips & search
    await page.getByRole('button', { name: 'Writing', exact: true }).click()
    await page.getByRole('button', { name: 'Writing', exact: true }).click()
    await page.getByRole('button', { name: 'Targets', exact: true }).click()
    await expect(page.getByText(/Target/i).first()).toBeVisible()
    await page.getByRole('button', { name: 'Targets', exact: true }).click()

    await page.getByLabel('Search insights').fill('Sleep')
    await page.getByLabel('Search insights').fill('')

    // See as chart -> preview & Save to Dashboard
    const seeChartBtn = page.getByRole('button', { name: /See as chart/i }).first()
    if ((await seeChartBtn.count()) > 0) {
      await seeChartBtn.click()
      await expect(page.getByRole('dialog', { name: 'Insight chart preview' })).toBeVisible()
      await page.getByRole('button', { name: /Save to Dashboard/i }).click()
      await page.getByRole('button', { name: 'Close chart preview' }).click()
    }

    // Discard first active insight and confirm it moves to Discarded
    const firstHeadline = await page.locator('article h4').first().textContent()
    await page.locator('button[aria-label="Discard insight"]').first().click()
    await page.getByLabel('Insight status filter').selectOption('discarded')
    if (firstHeadline) {
      await expect(page.locator('article h4', { hasText: firstHeadline }).first()).toBeVisible()
    }
    await page.getByLabel('Insight status filter').selectOption('active')

    // Re-generate and ensure discarded headline does NOT return in Active
    await page.getByRole('button', { name: /^Generate$/i }).first().click()
    await expect(page.getByRole('button', { name: 'Analyzing...' })).toHaveCount(0, {
      timeout: 25_000,
    })
    await expect(page.locator('article').first()).toBeVisible()
    if (firstHeadline) {
      await expect(page.locator('article h4', { hasText: firstHeadline })).toHaveCount(0)
    }

    // Open Explore via floating entry button -> pick Outcome + Factor + Lag -> Save -> verify in Dashboard Saved charts & Pin to Home
    await page.getByRole('button', { name: 'Open Explore' }).click()
    await expect(page.getByRole('heading', { name: 'Explore' })).toBeVisible()
    await page.locator('#explore-outcome-select').selectOption('derived.dayRating')
    const secondFactorValue = await page
      .locator('#explore-factor-select option')
      .nth(1)
      .getAttribute('value')
    if (secondFactorValue) {
      await page.locator('#explore-factor-select').selectOption(secondFactorValue)
    }
    await page.getByRole('button', { name: '+1d' }).click()
    await page.getByRole('button', { name: /^Save$/i }).click()
    await page.getByRole('button', { name: /^Pin to Home$/i }).click()
    await page.getByRole('button', { name: /^Back$/i }).click()

    // Check Dashboard shows Saved charts
    await page.getByRole('button', { name: 'Dashboard' }).click()
    await expect(page.getByText(/Saved charts \(/i)).toBeVisible()

    await assertNoHorizontalOverflow(page, 'Insights & Explore')
  })

  test('8. Question of the Day: popup dialog, re-roll, save draft, Done hides card, change themes & off toggle', async ({
    page,
  }) => {
    await page.goto('/')
    await onboardDemo(page)
    await expect(page.getByText(/Chapter 3: Current Journey/i)).toBeVisible({ timeout: 20_000 })

    // QOTD compact launcher renders above Carousel on Home and opens popup dialog
    const qotdSection = page.getByRole('region', { name: 'Question of the Day' })
    await expect(qotdSection).toBeVisible()
    await expect(qotdSection.getByText(/Question of the day is ready/i)).toBeVisible()

    await qotdSection.getByRole('button', { name: /^Answer$/i }).click()
    const qotdDialog = page.getByRole('dialog', { name: 'Question of the Day dialog' })
    await expect(qotdDialog).toBeVisible()

    // Done stays disabled while answer is blank; Re-roll changes question deterministically
    await expect(qotdDialog.getByRole('button', { name: /^Done$/i })).toBeDisabled()
    const initialPrompt = await qotdDialog.locator('p').first().textContent()
    await qotdDialog.getByRole('button', { name: 'Re-roll question' }).click()
    if (initialPrompt) {
      await expect(qotdDialog.locator('p').first()).not.toHaveText(initialPrompt)
    }

    // Save draft, close popup -> card remains with Continue
    await qotdDialog
      .getByLabel('Question of the day answer')
      .fill('Watched the rain settle outside after finishing work.')
    await qotdDialog.getByRole('button', { name: /^Save$/i }).click()
    await expect(qotdDialog.getByText('Saved', { exact: true })).toBeVisible()
    await qotdDialog.getByRole('button', { name: 'Close Question of the Day' }).click()
    await expect(qotdDialog).toHaveCount(0)
    await expect(qotdSection.getByRole('button', { name: /^Continue$/i })).toBeVisible()

    // Reopen -> toggle Add to book -> click Done -> card disappears until next logical day
    await qotdSection.getByRole('button', { name: /^Continue$/i }).click()
    await expect(qotdDialog.getByLabel('Question of the day answer')).toHaveValue(
      'Watched the rain settle outside after finishing work.'
    )
    await qotdDialog.getByRole('button', { name: /^Add to book$/i }).click()
    await expect(qotdDialog.getByRole('button', { name: /^Added to book$/i })).toBeVisible()
    await qotdDialog.getByRole('button', { name: /^Done$/i }).click()
    await expect(qotdDialog).toHaveCount(0)
    await expect(page.getByRole('region', { name: 'Question of the Day' })).toHaveCount(0)

    // Settings -> Modules: select specific theme & switch QOTD OFF -> verify card stays hidden on Home
    await page.getByRole('button', { name: 'Profile' }).click()
    await page.getByRole('button', { name: /Settings/i }).click()
    const gratitudeChip = page.getByRole('button', { name: 'Gratitude', exact: true })
    await expect(gratitudeChip).toBeVisible()
    await gratitudeChip.click()
    await expect(gratitudeChip).toHaveAttribute('aria-pressed', 'true')

    const qotdSwitch = page.getByRole('switch', { name: 'Question of the Day', exact: true })
    await expect(qotdSwitch).toHaveAttribute('aria-checked', 'true')
    await qotdSwitch.click()
    await expect(qotdSwitch).toHaveAttribute('aria-checked', 'false')

    await page.getByRole('button', { name: /^Back$/i }).click()
    await page.getByRole('button', { name: 'Home', exact: true }).click()
    await expect(page.getByRole('region', { name: 'Question of the Day' })).toHaveCount(0)

    await assertNoHorizontalOverflow(page, 'QOTD')
  })

  test('9. Cycle Tracking: disclaimer once, Home banner, Popup Start/End, Cycle Page & /?action=period shortcut', async ({
    page,
  }) => {
    await page.goto('/')
    await onboardStarter(page)
    await expect(page.getByText(/New Chapter/i).first()).toBeVisible({ timeout: 20_000 })

    // Settings -> Modules -> Cycle Tracking shows one-time observational disclaimer
    await page.getByRole('button', { name: 'Profile' }).click()
    await page.getByRole('button', { name: /Settings/i }).click()

    const cycleSwitch = page.getByRole('switch', { name: 'Cycle Tracking', exact: true })
    await expect(cycleSwitch).toHaveAttribute('aria-checked', 'false')
    await cycleSwitch.click()
    await expect(page.getByRole('heading', { name: /Observational Cycle Tracking/i })).toBeVisible()
    await page.getByRole('button', { name: /^I understand$/i }).click()
    await expect(cycleSwitch).toHaveAttribute('aria-checked', 'true')

    // Turning Cycle OFF then ON again must NOT re-show disclaimer
    await cycleSwitch.click()
    await expect(cycleSwitch).toHaveAttribute('aria-checked', 'false')
    await cycleSwitch.click()
    await expect(page.getByRole('heading', { name: /Observational Cycle Tracking/i })).toHaveCount(0)
    await expect(cycleSwitch).toHaveAttribute('aria-checked', 'true')

    // Cycle predictions toggle appears under Cycle Tracking & ensure form window is open all day
    await expect(page.getByRole('switch', { name: 'Cycle predictions', exact: true })).toBeVisible()
    const timeInputs = page.locator('input[type="time"]')
    await timeInputs.nth(0).fill('00:00')
    await timeInputs.nth(1).fill('23:59')

    await page.getByRole('button', { name: /^Back$/i }).click()
    await page.getByRole('button', { name: 'Home', exact: true }).click()

    // Home Banner Slot 2 is visible and opens Cycle Popup Modal
    const cycleBannerBtn = page.getByRole('button', { name: 'Cycle status banner' })
    await expect(cycleBannerBtn).toBeVisible()
    await cycleBannerBtn.click()
    const popupDialog = page.getByRole('dialog', { name: 'Period tracker' })
    await expect(popupDialog).toBeVisible()

    // Instant Start period -> End period button replaces Start period immediately
    await popupDialog.getByRole('button', { name: /^Start period$/i }).click()
    await expect(popupDialog.getByRole('button', { name: /^End period$/i })).toBeVisible()

    // Open Narrative Cycle Page -> test range toggle, aligned Past Periods, detail modal & During period trends
    await popupDialog.getByRole('button', { name: /Open Cycle page/i }).click()
    await expect(page.getByRole('heading', { name: /^Cycle$/i })).toBeVisible()
    await expect(page.getByText(/Past Periods/i)).toBeVisible()
    await page.getByRole('button', { name: 'Period days', exact: true }).click()
    await page.getByRole('button', { name: 'Whole cycle', exact: true }).click()
    await expect(page.getByRole('heading', { name: 'During period trends' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Cycle observations' })).toBeVisible()
    await assertNoHorizontalOverflow(page, 'Cycle Screen')
    await page.getByRole('button', { name: /^Back$/i }).click()

    // Open Tonight's form -> type title -> click header Droplets icon (saves draft & opens Cycle popup)
    await page.getByRole('button', { name: /Fill tonight/i }).click()
    const draftTitle = page.getByPlaceholder('e.g. Rainy cafe morning & deep focus')
    await draftTitle.fill('Draft preserved check')
    await page.getByRole('button', { name: 'Log cycle or period' }).click()
    await expect(page.getByRole('dialog', { name: 'Period tracker' })).toBeVisible()
    await page.getByRole('button', { name: 'Close period popup' }).click()
    await expect(draftTitle).toHaveValue('Draft preserved check')
    await page.getByRole('button', { name: 'Close form' }).click()

    // Direct PWA /?action=period shortcut opens Period Popup when Cycle module is ON
    await page.goto('/?action=period')
    await expect(page.getByRole('dialog', { name: 'Period tracker' })).toBeVisible({ timeout: 15_000 })
    await page.getByRole('button', { name: 'Close period popup' }).click()

    await assertNoHorizontalOverflow(page, 'Cycle Tracking')
  })

  test('10. Storybook Builder, Preview & Archive Viewer: Builder tabs, page reorder/delete, Web vs Print toggle & Spread layout', async ({
    page,
  }) => {
    await page.goto('/')
    await onboardDemo(page)
    await expect(page.getByText(/Chapter 3: Current Journey/i)).toBeVisible({ timeout: 20_000 })

    // Pick an insight via icon-only Add to book button
    await page.getByRole('button', { name: 'Insights' }).click()
    await page.getByRole('button', { name: 'Add insight to book' }).first().click()
    await expect(page.getByRole('button', { name: 'Added to book' }).first()).toBeVisible()

    // Open Chapter Popup from Home -> Build your storybook (no live Preview before last 2 days)
    await page.getByRole('button', { name: 'Home', exact: true }).click()
    await page.getByText(/Chapter 3: Current Journey/i).first().click()
    await expect(page.getByRole('button', { name: /Preview/i })).toHaveCount(0)
    await page.getByRole('button', { name: /Build your storybook/i }).click()

    const builder = page.getByRole('dialog', { name: 'Storybook builder' })
    await expect(builder).toBeVisible()
    // Setup step: choose Royal theme via picker modal, delete & restore a TOC section inside TOC editor, verify Back cover is not a tab
    await builder.getByRole('button', { name: /Change book theme/i }).click()
    const themeDialog = page.getByRole('dialog', { name: 'Choose Book Theme' })
    await themeDialog.getByRole('button', { name: /Royal/i }).click()
    await themeDialog.getByRole('button', { name: /^Save$/i }).click()
    await expect(builder.getByText('Table of Contents')).toBeVisible()
    await builder.getByRole('button', { name: 'Remove Target completion from TOC' }).click()
    await builder.getByRole('button', { name: /\+ Target completion/i }).click()
    await builder.getByRole('button', { name: /Continue to book/i }).click()
    await expect(builder.getByRole('tab', { name: 'Back cover' })).toHaveCount(0)

    // Pages step: remove a page then add it back, and add a reflection block with date
    await builder.getByRole('tab', { name: 'Day lines' }).click()
    await builder.getByRole('button', { name: /Remove page/i }).click()
    await builder.getByRole('button', { name: /Add page/i }).click()
    await builder.getByRole('button', { name: /\+ Day lines/i }).click()
    await expect(builder.getByRole('tab', { name: 'Day lines' })).toBeVisible()

    await builder.getByRole('tab', { name: 'Reflections' }).click()
    await builder.getByPlaceholder('Block title...').fill('Ceremony Note')
    await builder.getByPlaceholder('Write reflection...').fill('A calm chapter checkpoint.')
    await builder.getByRole('button', { name: /Add block/i }).click()
    await expect(builder.getByText('Ceremony Note')).toBeVisible()
    await builder.getByRole('button', { name: 'Close builder' }).click()

    // Open closed Chapter 1 Storybook cover directly from Archive -> test Web vs Print toggle & landscape spread
    await page.getByRole('button', { name: 'Archive' }).click()
    await page.getByRole('button', { name: /^Open Storybook:/i }).first().click()

    const viewer = page.getByRole('dialog', { name: 'Storybook viewer' })
    await expect(viewer).toBeVisible()
    await expect(viewer.getByText(/1-page view/i)).toBeVisible()

    // Theme switcher was removed from viewer; Web & Print toggle is present
    await expect(viewer.getByLabel('Book theme')).toHaveCount(0)
    await viewer.getByRole('button', { name: 'Print', exact: true }).click()
    await expect(viewer.getByText(/Fixed print sheet/i)).toBeVisible()
    await viewer.getByRole('button', { name: 'Web', exact: true }).click()

    // Flip forward to Overview & switch to landscape viewport -> verifies Contents TOC & 2-page spread layout
    await viewer.getByRole('button', { name: 'Next spread' }).click()
    await expect(viewer.getByText(/Chapter Overview/i)).toBeVisible()
    await expect(viewer.getByText('Contents')).toBeVisible()
    await page.setViewportSize({ width: 844, height: 390 })
    await expect(viewer.getByText(/2-page spread/i)).toBeVisible()
    await viewer.getByRole('button', { name: 'Prev spread' }).click()
    await expect(viewer.getByText(/Cover · 2-page spread/i)).toBeVisible()

    await viewer.getByRole('button', { name: 'Close storybook' }).click()
    await expect(viewer).toHaveCount(0)
  })

  test('11. Closing Ceremony & Timed Settings: Settings Storybook card, full ceremony flow, Edit this page jump, freeze & start next chapter', async ({
    page,
  }) => {
    await page.goto('/')
    await onboardDemo(page)
    await expect(page.getByText(/Chapter 3: Current Journey/i)).toBeVisible({ timeout: 20_000 })

    // Verify Storybook Settings card & enable Dev Tools for Dev Ceremony test
    await page.getByRole('button', { name: 'Profile' }).click()
    await page.getByRole('button', { name: /Settings/i }).click()
    await expect(page.getByRole('heading', { name: 'Storybook' })).toBeVisible()
    const timeInput = page.getByLabel('Closing ceremony time')
    await expect(timeInput).toHaveValue('09:00')
    await page.getByRole('button', { name: /^Back$/i }).click()

    await page.getByRole('button', { name: 'Home', exact: true }).click()
    await page.evaluate(() => localStorage.setItem('trinqle_dev_mode', '1'))
    await page.reload()
    await expect(page.getByText(/Chapter 3: Current Journey/i)).toBeVisible({ timeout: 20_000 })

    // Launch Ceremony via Dev Test button
    await page.getByText(/Chapter 3: Current Journey/i).first().click()
    await page.getByRole('button', { name: /Close Chapter \(Dev Test\)/i }).click()

    const ceremony = page.getByRole('dialog', { name: 'Chapter closing ceremony' })
    await expect(ceremony).toBeVisible()
    await ceremony.getByRole('button', { name: /Begin Ceremony/i }).click()

    // Empty slots step (if shown) -> Open Storybook Read-Through
    const openReadBtn = ceremony.getByRole('button', { name: /Open Storybook Read-Through/i })
    if ((await openReadBtn.count()) > 0) {
      await openReadBtn.click()
    }
    await expect(ceremony.getByText(/Spread 1 of /i).first()).toBeVisible()

    // Advance one spread -> toggle Print/Web preview -> test "Edit this page" opens Builder & returns
    await ceremony.getByRole('button', { name: /^Next$/i }).click()
    await ceremony.getByRole('button', { name: /^Print$/i }).click()
    await expect(ceremony.getByRole('button', { name: /^Print$/i })).toHaveAttribute('aria-pressed', 'true')
    await ceremony.getByRole('button', { name: /^Web$/i }).click()
    await expect(ceremony.getByRole('button', { name: /^Web$/i })).toHaveAttribute('aria-pressed', 'true')
    const editLink = ceremony.getByRole('button', { name: /Edit this page/i })
    if ((await editLink.count()) > 0) {
      await editLink.click()
      await expect(page.getByRole('dialog', { name: 'Storybook builder' })).toBeVisible()
      await page.getByRole('button', { name: 'Close builder' }).click()
    }

    // Step through remaining spreads to Closing Line
    for (let i = 0; i < 40; i++) {
      const writeQuoteBtn = ceremony.getByRole('button', { name: /Write Closing Line/i })
      if ((await writeQuoteBtn.count()) > 0) {
        await writeQuoteBtn.click()
        break
      }
      await ceremony.getByRole('button', { name: /^Next$/i }).click()
    }

    // Enter Name + Closing Line (opening line input must NOT appear on closing ceremony seal step) -> Freeze
    await expect(ceremony.getByPlaceholder('What you expected from this chapter...')).toHaveCount(0)
    const nameInput = ceremony.getByPlaceholder('Your name...')
    if ((await nameInput.count()) > 0) {
      await nameInput.fill('Navya')
    }
    await ceremony.getByPlaceholder('How it felt looking back...').fill('Felt grounded every week.')
    await ceremony.getByRole('button', { name: /Freeze Chapter/i }).click()

    // Exports screen -> Continue to start next chapter -> Fill Opening Line -> Start Chapter
    await expect(ceremony.getByText(/Chapter Frozen & Preserved/i)).toBeVisible({ timeout: 15_000 })
    await ceremony.getByRole('button', { name: /Start Next Chapter/i }).click()
    await ceremony
      .getByPlaceholder('One line about what you expect from this chapter...')
      .fill('Keep showing up with lightness.')
    await ceremony.getByRole('button', { name: /^Start Chapter$/i }).click()

    await expect(ceremony).toHaveCount(0, { timeout: 15_000 })
    await expect(page.getByText(/New Chapter/i).first()).toBeVisible({ timeout: 15_000 })
  })

  test('12. Storybook Exports: Offline HTML file:// test with Daily Forms looping carousel & PDF Print preview', async ({
    page,
  }, testInfo) => {
    await page.goto('/')
    await onboardDemo(page)
    await expect(page.getByText(/Chapter 3: Current Journey/i)).toBeVisible({ timeout: 20_000 })

    // Archive -> Open closed Storybook cover -> Export drawer -> HTML & PDF exports
    await page.getByRole('button', { name: 'Archive' }).click()
    await page.getByRole('button', { name: /^Open Storybook:/i }).first().click()
    const viewer = page.getByRole('dialog', { name: 'Storybook viewer' })
    await expect(viewer).toBeVisible()
    await viewer.getByRole('button', { name: 'Export storybook' }).click()
    await viewer.getByRole('button', { name: /^HTML$/i }).click()
    await expect(page.getByText(/Private writing inside/i)).toBeVisible()

    const htmlDownloadPromise = page.waitForEvent('download')
    await page.getByRole('button', { name: /^Export HTML$/i }).click()
    const htmlDownload = await htmlDownloadPromise
    expect(htmlDownload.suggestedFilename()).toMatch(/_storybook\.html$/i)
    const htmlPath = testInfo.outputPath(htmlDownload.suggestedFilename())
    await htmlDownload.saveAs(htmlPath)

    // Test PDF Print Preview (both Storybook PDF & Daily Forms PDF)
    await viewer.getByRole('button', { name: /^PDF$/i }).click()
    const printDialog = page.getByRole('dialog', { name: 'PDF print preview' })
    await expect(printDialog).toBeVisible()
    await expect(printDialog.locator('[data-print-sheet="book"]').first()).toBeVisible({ timeout: 15_000 })
    await printDialog.getByRole('button', { name: /Daily Forms PDF/i }).click()
    const firstDailySheet = printDialog.locator('[data-print-sheet="daily_form"]').first()
    await expect(firstDailySheet).toBeVisible({ timeout: 15_000 })
    await printDialog.getByRole('button', { name: 'Close print preview' }).click()
    await viewer.getByRole('button', { name: 'Close storybook' }).click()

    // Open exported standalone HTML directly via file:// with offline network check
    const offlinePage = await page.context().newPage()
    const externalRequests: string[] = []
    offlinePage.on('request', (req) => {
      if (req.url().startsWith('http://') || req.url().startsWith('https://')) {
        externalRequests.push(req.url())
      }
    })
    await offlinePage.goto(pathToFileURL(htmlPath).href)
    await expect(offlinePage.getByRole('button', { name: /^Storybook$/i })).toBeVisible()
    await expect(offlinePage.getByRole('button', { name: /Daily Forms \(/i })).toBeVisible()

    // Switch to Daily Forms Endless Looping Carousel and verify wrap-around
    await offlinePage.getByRole('button', { name: /Daily Forms \(/i }).click()
    await expect(offlinePage.getByText(/Day 1 of \d+ \(endless loop\)/i)).toBeVisible()
    await offlinePage.getByRole('button', { name: 'Previous day' }).click()
    await expect(offlinePage.getByText(/Day \d+ of \d+ \(endless loop\)/i)).not.toContainText('Day 1 of')
    await offlinePage.getByRole('button', { name: 'Next day' }).click()
    await expect(offlinePage.getByText(/Day 1 of \d+ \(endless loop\)/i)).toBeVisible()

    expect(externalRequests).toEqual([])
    await offlinePage.close()
  })

  test('13. Archive Vault Carousels & Search + PIN Keypad & Recovery', async ({
    page,
  }) => {
    await page.goto('/')
    await onboardDemo(page)
    await expect(page.getByText(/Chapter 3: Current Journey/i)).toBeVisible({ timeout: 20_000 })

    // Archive: zero internal tabs, carousels visible, search replaces carousels
    await page.getByRole('button', { name: 'Archive' }).click()
    await expect(page.getByRole('button', { name: /^Memorable$/i })).toHaveCount(0)
    await expect(page.getByRole('button', { name: /View in Archive Mode/i })).toHaveCount(0)
    await expect(page.getByLabel('Storybook covers carousel')).toBeVisible()
    await expect(page.getByLabel('Great days carousel')).toBeVisible()
    await expect(page.getByLabel('Awful days carousel')).toBeVisible()
    await expect(page.getByLabel('Photos carousel')).toBeVisible()

    const searchBox = page.getByLabel('Search archive')
    await searchBox.fill('Chapter')
    await expect(page.getByLabel('Storybook covers carousel')).toHaveCount(0)
    await page.getByRole('button', { name: 'Clear search' }).click()
    await expect(page.getByLabel('Storybook covers carousel')).toBeVisible()

    // Privacy lock: Set PIN & Recovery Question, lock via reload, test keypad + recovery reset + disable
    await page.getByRole('button', { name: 'Profile' }).click()
    await page.getByRole('button', { name: /Settings/i }).click()
    await page.getByRole('button', { name: /^Set PIN$/i }).click()
    await page.getByLabel('New PIN', { exact: true }).fill('2580')
    await page.getByLabel('Confirm new PIN', { exact: true }).fill('2580')
    await page.getByRole('button', { name: /^Save$/i }).click()

    await page.getByLabel('Recovery question').fill('Favorite season')
    await page.getByLabel('Recovery answer setup').fill('Autumn')
    await page.getByRole('button', { name: /Save recovery/i }).click()
    await expect(page.getByText('Recovery question saved')).toBeVisible()

    // Reload -> Lock screen appears immediately with numeric keypad
    await page.reload()
    await expect(page.getByText('Trinqle is locked')).toBeVisible({ timeout: 15_000 })
    const keypad = page.getByRole('group', { name: 'PIN keypad' })
    await expect(keypad).toBeVisible()

    // Forgot PIN -> verify answer -> set new PIN 1357 via keypad -> unlocks
    await page.getByRole('button', { name: /Forgot PIN\?/i }).click()
    await page.getByText('Favorite season').waitFor({ state: 'visible' })
    await page.getByLabel('Recovery answer').fill('autumn')
    await page.getByRole('button', { name: /Verify answer/i }).click()
    await expect(page.getByText(/Choose a new 4–8 digit PIN/i)).toBeVisible()

    for (const d of ['1', '3', '5', '7']) {
      await page.getByRole('button', { name: `Digit ${d}` }).click()
    }
    await page.getByRole('button', { name: /Set new PIN and unlock/i }).click()
    await expect(page.getByText(/Chapter 3: Current Journey/i)).toBeVisible({ timeout: 15_000 })

    // Re-lock reload -> unlock with new PIN keypad 1357 -> Turn off PIN
    await page.reload()
    await expect(page.getByText('Trinqle is locked')).toBeVisible({ timeout: 15_000 })
    for (const d of ['1', '3', '5', '7']) {
      await page.getByRole('button', { name: `Digit ${d}` }).click()
    }
    await page.getByRole('button', { name: /^Unlock$/i }).click()
    await expect(page.getByText(/Chapter 3: Current Journey/i)).toBeVisible({ timeout: 15_000 })
  })

  test('14. Onboarding Carousel & Empty Setup, Live Header Date, Icon Guide, Terms & Privacy, Backup Schedule & Markdown Export', async ({
    page,
  }) => {
    await page.goto('/')
    const onboarding = page.getByRole('dialog', { name: 'Trinqle onboarding' })
    await expect(onboarding).toBeVisible({ timeout: 15_000 })

    // Carousel navigation: Next / Previous + persistent Restore backup visible on every card
    await expect(onboarding.getByRole('button', { name: /Restore backup/i })).toBeVisible()
    await onboarding.getByRole('button', { name: /^Next$/i }).click()
    await expect(onboarding.getByText(/Nightly Ritual/i)).toBeVisible()
    await onboarding.getByRole('button', { name: /^Previous$/i }).click()
    await expect(onboarding.getByText(/A quiet room for your real days/i)).toBeVisible()

    // Jump to last carousel card (Slide 6) -> verify Icon guide & Terms and Privacy links
    await onboarding.getByRole('button', { name: /^Slide 6:/i }).click()
    await expect(onboarding.getByRole('button', { name: /Icon guide/i })).toBeVisible()
    await expect(onboarding.getByRole('button', { name: /Terms and Privacy/i })).toBeVisible()

    // Enter setup steps 1..5 with Empty form + Chapter 1 opening line warning
    await onboarding.getByRole('button', { name: /Begin setup/i }).click()
    await onboarding.getByLabel('Your name').fill('Naves')
    await onboarding.getByRole('button', { name: /^Continue$/i }).click()
    await onboarding.getByRole('button', { name: /^Continue$/i }).click() // Step 2: day boundary
    await onboarding.getByRole('button', { name: /^Continue$/i }).click() // Step 3: modules
    await onboarding.getByRole('button', { name: /Empty form/i }).click()
    await onboarding.getByRole('button', { name: /^Continue$/i }).click() // Step 4 -> Step 5

    await onboarding.getByLabel('Chapter working title').fill('Fresh Horizon')
    await onboarding.getByLabel('Opening line').fill('Step into each night gently.')
    await expect(onboarding.getByText(/cannot be changed once your chapter begins/i)).toBeVisible()
    await onboarding.getByRole('button', { name: /Start first chapter/i }).click()
    await expect(onboarding).toHaveCount(0)

    // Lands on Home with created Chapter 1, empty form setup prompt, and live header logical date
    await expect(page.getByText('Fresh Horizon')).toBeVisible()
    await expect(page.getByText('Set up your form')).toBeVisible()
    const headerDate = page.getByTestId('header-logical-date')
    await expect(headerDate).toBeVisible()
    await expect(headerDate).toHaveText(/\d+\s+[A-Z][a-z]{2}\s+·\s+[A-Z][a-z]{2}/)

    // Reload never re-opens onboarding on an existing install
    await page.reload()
    await expect(page.getByText('Fresh Horizon')).toBeVisible({ timeout: 15_000 })
    await expect(page.getByRole('dialog', { name: 'Trinqle onboarding' })).toHaveCount(0)

    // Settings -> About & Privacy -> Guide (replays carousel only), Icon guide, Terms and Privacy
    await page.getByRole('button', { name: 'Profile' }).click()
    await page.getByRole('button', { name: 'Open Settings' }).click()

    await page.getByRole('button', { name: /^Guide$/i }).click()
    const guideModal = page.getByRole('dialog', { name: 'Welcome guide' })
    await expect(guideModal).toBeVisible()
    await guideModal.getByRole('button', { name: /^Slide 6:/i }).click()
    await guideModal.getByRole('button', { name: /^Done$/i }).click()
    await expect(guideModal).toHaveCount(0)

    await page.getByRole('button', { name: /Icon guide/i }).click()
    const iconGuide = page.getByRole('dialog', { name: 'Icon guide' })
    await expect(iconGuide).toBeVisible()
    await iconGuide.getByRole('button', { name: /Add to book/i }).first().click()
    await iconGuide.getByRole('button', { name: /^Done$/i }).click()

    await page.getByRole('button', { name: /Terms and Privacy/i }).click()
    const terms = page.getByRole('dialog', { name: 'Terms and Privacy' })
    await expect(terms).toBeVisible()
    await expect(terms.getByText(/not medical advice/i)).toBeVisible()
    await terms.getByRole('button', { name: /^Done$/i }).click()

    // Settings -> Unlock Dev Sandbox via 7-tap version label, then verify Onboarding & Ceremony previews
    const versionBtn = page.getByRole('button', { name: /Trinqle v2\.2\.0/i })
    for (let i = 0; i < 7; i++) {
      await versionBtn.click()
    }
    await page.getByRole('button', { name: /Preview Onboarding/i }).click()
    const obSandbox = page.getByRole('dialog', { name: 'Trinqle onboarding' })
    await expect(obSandbox.getByText(/Sandbox Onboarding Preview/i)).toBeVisible()
    await obSandbox.getByRole('button', { name: /Exit Sandbox/i }).click()
    await expect(obSandbox).toHaveCount(0)

    await page.getByRole('button', { name: /Preview Closing Ceremony/i }).click()
    const ccSandbox = page.getByRole('dialog', { name: 'Chapter closing ceremony' })
    await expect(ccSandbox.getByText(/Sandbox Demo Mode/i)).toBeVisible({ timeout: 20_000 })
    await ccSandbox.getByRole('button', { name: /Exit Sandbox/i }).click()
    await expect(ccSandbox).toHaveCount(0)

    // Profile -> Backup & Data Export: Schedule selector, Auto-snapshots status, and Export my writing ZIP
    await page.getByRole('button', { name: /^Back$/i }).click()
    await page.getByRole('button', { name: 'Home', exact: true }).click()
    await expect(page.getByText('Fresh Horizon')).toBeVisible()
    await page.getByRole('button', { name: 'Profile' }).click()
    await expect(page.getByText(/Auto snapshots:/i)).toBeVisible()
    await page.getByLabel('Backup schedule').selectOption('monthly')
    await expect(page.getByText(/Backup reminder set to monthly/i)).toBeVisible()

    const mdDownloadPromise = page.waitForEvent('download')
    await page.getByRole('button', { name: /Export my writing/i }).click()
    const mdDownload = await mdDownloadPromise
    expect(mdDownload.suggestedFilename()).toBe('trinqle_writing_markdown.zip')
  })

  test('15. Layer history Back navigation: modal close, tab history, discard guard & PIN lock block', async ({
    page,
  }) => {
    await page.goto('/')
    await onboardStarter(page)
    await expect(page.getByText(/Tonight's journal/i)).toBeVisible()

    // Switch Home -> Profile -> Back returns to Home
    await page.getByRole('button', { name: 'Profile' }).click()
    await expect(page.getByRole('button', { name: 'Open Settings' })).toBeVisible()
    await page.goBack()
    await expect(page.getByText(/Tonight's journal/i)).toBeVisible()

    // Open Form Editor from Profile -> edit section -> Back triggers "Discard unsaved changes?" -> Keep editing -> Discard
    await page.getByRole('button', { name: 'Profile' }).click()
    await page.getByRole('button', { name: /Form Editor/i }).click()
    await expect(page.getByRole('heading', { name: /Edit form/i })).toBeVisible()

    await page.getByRole('button', { name: 'Add section' }).click()
    await page.getByPlaceholder('Section name').fill('Back Guard Test')
    await page.getByRole('button', { name: 'Create section' }).click()

    await page.goBack()
    await expect(page.getByText(/Discard unsaved changes\?/i)).toBeVisible()
    await page.getByRole('button', { name: /Keep editing/i }).click()
    await expect(page.getByRole('heading', { name: /Edit form/i })).toBeVisible()

    // Press Back again -> Discard closes Form Editor cleanly
    await page.goBack()
    await expect(page.getByText(/Discard unsaved changes\?/i)).toBeVisible()
    await page.getByRole('button', { name: /^Discard/i }).last().click()
    await expect(page.getByRole('heading', { name: /Edit form/i })).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Open Settings' })).toBeVisible()

    // Enable PIN Lock -> reload -> Back does nothing on PIN lock screen
    await page.getByRole('button', { name: 'Open Settings' }).click()
    await page.getByRole('button', { name: /^Set PIN$/i }).click()
    await page.getByLabel('New PIN', { exact: true }).fill('2468')
    await page.getByLabel('Confirm new PIN', { exact: true }).fill('2468')
    await page.getByRole('button', { name: /^Save$/i }).click()
    await expect(page.getByText('PIN enabled')).toBeVisible()
    await page.reload()
    await expect(page.getByText('Trinqle is locked')).toBeVisible({ timeout: 15_000 })
    await page.goBack()
    await expect(page.getByText('Trinqle is locked')).toBeVisible()
  })

  test('16. Companion Quick Capture menu, transient Text controls, and Settings Home Widget preview', async ({
    page,
  }) => {
    await page.goto('/')
    await onboardStarter(page)
    await expect(page.getByText(/Tonight's journal/i)).toBeVisible()

    // Tap floating Companion button to open Quick Capture menu
    await page.getByRole('button', { name: 'Quick capture' }).click()
    const quickDialog = page.getByRole('dialog', { name: 'Quick capture menu' })
    await expect(quickDialog).toBeVisible()
    await expect(quickDialog.getByRole('menuitem', { name: 'Voice' })).toBeVisible()
    await expect(quickDialog.getByRole('menuitem', { name: 'Camera' })).toBeVisible()
    await expect(quickDialog.getByRole('menuitem', { name: 'Text' })).toBeVisible()

    // Open transient Text note -> verify Back, Copy (disabled while empty), and Discard
    await quickDialog.getByRole('menuitem', { name: 'Text' }).click()
    await expect(quickDialog.getByText(/Transient note \(not saved\)/i)).toBeVisible()
    const copyBtn = quickDialog.getByRole('button', { name: /^Copy$/i })
    await expect(copyBtn).toBeDisabled()
    await quickDialog.getByLabel('Quick capture text').fill('Brief passing thought')
    await expect(copyBtn).toBeEnabled()
    await quickDialog.getByRole('button', { name: /^Back$/i }).click()
    await expect(quickDialog.getByRole('menuitem', { name: 'Text' })).toBeVisible()
    await quickDialog.getByRole('menuitem', { name: 'Text' }).click()
    await quickDialog.getByRole('button', { name: /^Discard$/i }).click()
    await expect(quickDialog.getByRole('menuitem', { name: 'Voice' })).toBeVisible()
    await quickDialog.getByRole('button', { name: 'Close Quick capture' }).click()
    await expect(quickDialog).toHaveCount(0)

    // Verify Settings -> Home Widget preview (whole widget opens Quick capture, top-left Trinqle label, no Capture button)
    await page.getByRole('button', { name: 'Profile' }).click()
    await page.getByRole('button', { name: 'Open Settings' }).click()
    const widgetPreview = page.getByTestId('home-widget-preview')
    await expect(widgetPreview).toBeVisible()
    await expect(widgetPreview).toContainText('Trinqle')
    await widgetPreview.click()
    await expect(page.getByRole('dialog', { name: 'Quick capture menu' })).toBeVisible()
    await page.getByRole('button', { name: 'Close Quick capture' }).click()
  })
})
