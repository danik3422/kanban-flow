// A light board: the board loads its cards without descriptions; a card loads its own when
// it opens, keeps what was saved, and shows a teammate's edit. Searching the board by a
// word that is only in a description still finds the card.
import { APP, check, createVerifiedUser, done, launch, SHOTS, uiLogin, watch } from '../lib.mjs'

const email = `light-${Date.now()}@example.com`
const password = 'Password123!'
const { call } = await createVerifiedUser({ email, password, name: 'Лёгкая Доска' })
const board = await call('POST', '/board/boards', { name: 'Релиз' })
const todo = await call('POST', `/board/boards/${board._id}/columns`, { title: 'Сделать', position: 0 })
const LONG = `<p>${'Проверить оплату в разных странах. '.repeat(60)}Ключ: <strong>мандарин</strong></p>`
const written = await call('POST', `/board/columns/${todo._id}/task`, { title: 'Оплата', description: LONG })
const plain = await call('POST', `/board/columns/${todo._id}/task`, { title: 'Логотип' })

const browser = await launch()
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
await context.addInitScript(() => localStorage.setItem('kanban-language', 'ru'))
const page = await context.newPage(); watch(page, 'light')
await page.goto(`${APP}/login`)
await uiLogin(page, email, password)
await page.waitForURL(/\/workspaces/)

// The board answer carries no description text, only whether there is one.
const contentResponse = page.waitForResponse((response) => response.url().endsWith(`/board/boards/${board._id}/content`))
await page.goto(`${APP}/workspaces/${board._id}`)
const content = await (await contentResponse).json()
const tasks = content.flatMap((column) => column.tasks)
check('the board loads without descriptions', tasks.every((task) => task.description === undefined) && !JSON.stringify(content).includes('мандарин'))
const tile = (taskId) => page.locator(`[data-task-id="${taskId}"]`)
await tile(written._id).waitFor()
check('the card with a description shows the badge', (await tile(written._id).getByLabel('Есть описание').count()) === 1)
check('the card without one does not', (await tile(plain._id).getByLabel('Есть описание').count()) === 0)

// Opening the card loads its description.
await tile(written._id).getByRole('button', { name: /Оплата/ }).first().click()
const dialog = page.locator('.cm-modal')
await dialog.locator('.cm-description strong', { hasText: 'мандарин' }).waitFor()
check('the open card shows its description', true)
await page.screenshot({ path: `${SHOTS}s50-card.png` })

// Edit it, close, reopen: the saved text is there.
await dialog.getByRole('button', { name: 'Изменить', exact: true }).click()
const editor = dialog.locator('.cm-description-editor [contenteditable="true"]')
await editor.click()
await page.keyboard.press('ControlOrMeta+a')
await page.keyboard.type('Новый текст про апельсин')
await dialog.locator('.cm-description-editor').getByRole('button', { name: 'Сохранить', exact: true }).click()
await dialog.locator('.cm-description', { hasText: 'апельсин' }).waitFor()
await page.keyboard.press('Escape')
await dialog.waitFor({ state: 'hidden' })
await tile(written._id).getByRole('button', { name: /Оплата/ }).first().click()
await dialog.locator('.cm-description', { hasText: 'апельсин' }).waitFor()
check('a saved description is there when the card opens again', !(await dialog.locator('.cm-description').innerText()).includes('мандарин'))

// A teammate's edit (through the API) shows in the open card.
await call('PATCH', `/board/tasks/${written._id}`, { description: '<p>Правка коллеги: грейпфрут</p>' })
await dialog.locator('.cm-description', { hasText: 'грейпфрут' }).waitFor({ timeout: 10000 })
check('an edit made elsewhere shows in the open card', true)
await page.keyboard.press('Escape')
await dialog.waitFor({ state: 'hidden' })

// Searching by a word only in a description finds the card, and follows edits.
await page.getByRole('button', { name: /Фильтр/ }).click()
const panel = page.getByRole('dialog', { name: 'Фильтр карточек' })
await panel.waitFor()
await panel.getByLabel('Слово').fill('грейпфрут')
await page.waitForFunction((id) => !document.querySelector(`[data-task-id="${id}"]`)?.className.includes('is-filtered-out'), written._id)
check('a word from the description finds the card', /is-filtered-out/.test(await tile(plain._id).getAttribute('class')))
await call('PATCH', `/board/tasks/${plain._id}`, { description: '<p>тоже грейпфрут</p>' })
await page.waitForFunction((id) => !document.querySelector(`[data-task-id="${id}"]`)?.className.includes('is-filtered-out'), plain._id, { timeout: 10000 })
check('a description edited during the search is found too', true)

await browser.close()
done()
