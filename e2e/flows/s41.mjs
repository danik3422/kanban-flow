// Checklist items as small tasks: an item is given to someone with a due date on the card,
// then shows up in My tasks as its own row and is ticked off there.
import { APP, check, createVerifiedUser, done, launch, SHOTS, uiLogin, watch } from '../lib.mjs'

const email = `itemizer-${Date.now()}@example.com`
const password = 'Password123!'
const { call, id } = await createVerifiedUser({ email, password, name: 'Ира Пунктова' })
const board = await call('POST', '/board/boards', { name: 'Релиз' })
const todo = await call('POST', `/board/boards/${board._id}/columns`, { title: 'В работе', position: 0 })
await call('POST', `/board/boards/${board._id}/columns`, { title: 'Готово', position: 1 })
const card = await call('POST', `/board/columns/${todo._id}/task`, { title: 'Выпустить версию', checklist: [{ text: 'Написать заметки' }, { text: 'Собрать сборку' }] })

const browser = await launch()
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
await context.addInitScript(() => localStorage.setItem('kanban-language', 'ru'))
const page = await context.newPage(); watch(page, 'itemizer')
await page.goto(`${APP}/login`)
await uiLogin(page, email, password)
await page.waitForURL(/\/workspaces/)

await page.goto(`${APP}/workspaces/${board._id}?task=${card._id}`)
const dialog = page.getByRole('dialog', { name: /Выпустить версию/ })
await dialog.waitFor()
await dialog.getByText('Написать заметки').hover()
await dialog.getByRole('button', { name: 'Назначить или датировать Написать заметки' }).click()
const picker = page.getByRole('dialog', { name: 'Пункт: Написать заметки' })
await picker.waitFor()
await picker.getByRole('button', { name: /Ира Пунктова/ }).click()
await picker.getByRole('button', { name: 'Завтра' }).click()
await page.screenshot({ path: `${SHOTS}s41-item-picker.png` })
await page.keyboard.press('Escape')
await picker.waitFor({ state: 'hidden' })
await dialog.getByRole('button', { name: /^для Ира Пунктова, срок/ }).waitFor()
check('the item shows its person and date', true)

const content = await call('GET', `/board/boards/${board._id}/content`)
const saved = (content.columns || content).flatMap((column) => column.tasks).find((task) => task._id === card._id)
const item = saved.checklist.find((entry) => entry.text === 'Написать заметки')
check('the person and date are saved', String(item.assignee) === String(id) && Boolean(item.dueDate))
check('the other item is untouched', saved.checklist.find((entry) => entry.text === 'Собрать сборку').assignee === null)
await page.screenshot({ path: `${SHOTS}s41-item-card.png` })
await page.keyboard.press('Escape')

// My tasks: the item is a row of its own, under tomorrow, and is ticked there.
await page.goto(`${APP}/my-tasks`)
const row = page.locator('.mt-row').filter({ hasText: 'Написать заметки' })
await row.waitFor()
check('the item is in My tasks with its card', await row.getByText('Пункт в «Выпустить версию»').isVisible())
check('it is under tomorrow', await page.locator('#mt-section-tomorrow').isVisible())
check('the card itself is not listed (it is not mine)', await page.locator('.mt-row').filter({ hasText: /^Выпустить версию/ }).count() === 0)
await page.screenshot({ path: `${SHOTS}s41-my-tasks.png` })
await row.getByRole('checkbox').click()
await page.getByText('Выполнено «Написать заметки»').waitFor()
const after = await call('GET', `/board/boards/${board._id}/content`)
const ticked = (after.columns || after).flatMap((column) => column.tasks).find((task) => task._id === card._id).checklist
check('ticking it in My tasks ticks only that item', ticked.map((entry) => entry.completed).join() === 'true,false')

await browser.close()
done()
