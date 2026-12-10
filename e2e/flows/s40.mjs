// Links between cards, "My cards" and saved filters: a card that waits for another shows
// "Blocked" until that one is done; "Mine" keeps only my cards; a filter is saved by name
// and brought back with one click.
import { APP, check, createVerifiedUser, done, launch, SHOTS, uiLogin, watch } from '../lib.mjs'

const email = `linker-${Date.now()}@example.com`
const password = 'Password123!'
const { call, id } = await createVerifiedUser({ email, password, name: 'Лев Связкин' })
const board = await call('POST', '/board/boards', { name: 'Запуск' })
const todo = await call('POST', `/board/boards/${board._id}/columns`, { title: 'Сделать', position: 0 })
await call('POST', `/board/boards/${board._id}/columns`, { title: 'Готово', position: 1 })
const design = await call('POST', `/board/columns/${todo._id}/task`, { title: 'Дизайн', position: 0 })
const build = await call('POST', `/board/columns/${todo._id}/task`, { title: 'Вёрстка', position: 1, assignees: [id] })

const browser = await launch()
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
await context.addInitScript(() => localStorage.setItem('kanban-language', 'ru'))
const page = await context.newPage(); watch(page, 'linker')
await page.goto(`${APP}/login`)
await uiLogin(page, email, password)
await page.waitForURL(/\/workspaces/)

// Link: "Вёрстка" waits for "Дизайн".
await page.goto(`${APP}/workspaces/${board._id}?task=${build._id}`)
const dialog = page.getByRole('dialog', { name: /Вёрстка/ })
await dialog.waitFor()
await dialog.getByRole('toolbar').getByRole('button', { name: 'Связь' }).click()
await page.getByLabel('Найти карточку на этой доске').fill('Диз')
await page.getByRole('button', { name: 'Дизайн Сделать' }).click()
await dialog.getByText('Ждёт 1 карточку').waitFor()
check('the card says it waits for another', true)
await page.screenshot({ path: `${SHOTS}s40-links.png` })
await page.keyboard.press('Escape')
await dialog.waitFor({ state: 'hidden' })

const tile = (taskId) => page.locator(`[data-task-id="${taskId}"]`)
await tile(build._id).getByText('Заблокирована').waitFor()
check('the tile shows "Blocked" in words', true)
const saved = await call('GET', `/board/boards/${board._id}/content`)
const savedBuild = (saved.columns || saved).flatMap((column) => column.tasks).find((task) => task._id === build._id)
check('the link is saved', savedBuild.blockedBy.join() === design._id)

// "Mine": only my card stays.
const mine = page.getByRole('button', { name: 'Мои карточки' })
await mine.click()
check('"Mine" is pressed', await mine.getAttribute('aria-pressed') === 'true')
check('a card that is not mine is dimmed', /is-filtered-out/.test(await tile(design._id).getAttribute('class')))
check('my card stays', !/is-filtered-out/.test(await tile(build._id).getAttribute('class')))

// Save the filter, clear it, bring it back.
await page.getByRole('button', { name: /Фильтр/ }).click()
const panel = page.getByRole('dialog', { name: 'Фильтр карточек' })
await panel.waitFor()
await panel.getByRole('button', { name: 'Сохранить этот фильтр' }).click()
await panel.getByLabel('Название фильтра').fill('Моё')
await panel.getByRole('button', { name: 'Сохранить', exact: true }).click()
await page.getByText('Сохранено «Моё»').waitFor()
const chip = panel.getByRole('button', { name: 'Моё', exact: true })
check('the saved filter is on', await chip.getAttribute('aria-pressed') === 'true')
await panel.getByRole('button', { name: 'Сбросить фильтры' }).click()
check('clearing turns it off', await chip.getAttribute('aria-pressed') === 'false')
await chip.click()
check('one click brings it back', await mine.getAttribute('aria-pressed') === 'true')
await page.screenshot({ path: `${SHOTS}s40-saved-filter.png` })
await page.keyboard.press('Escape')
await mine.click()

// Finishing "Дизайн" (elsewhere) frees "Вёрстка".
await call('PATCH', `/board/tasks/${design._id}`, { completed: true })
await tile(build._id).getByText('Заблокирована').waitFor({ state: 'detached' })
check('the badge goes when the other card is done', true)

await browser.close()
done()
