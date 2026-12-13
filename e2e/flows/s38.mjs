// Card templates: a card is saved as a template from its menu, then a new card is made
// from it in another list, with the description, labels and a fresh checklist.
import { APP, check, createVerifiedUser, done, launch, SHOTS, uiLogin, watch } from '../lib.mjs'

const email = `templater-${Date.now()}@example.com`
const password = 'Password123!'
const { call } = await createVerifiedUser({ email, password, name: 'Тамара Шаблонова' })
const board = await call('POST', '/board/boards', { name: 'Поддержка' })
await call('POST', `/board/boards/${board._id}/labels`, { name: 'баг', color: 'red' })
const inbox = await call('POST', `/board/boards/${board._id}/columns`, { title: 'Входящие', position: 0 })
const urgent = await call('POST', `/board/boards/${board._id}/columns`, { title: 'Срочно', position: 1 })
const source = await call('POST', `/board/columns/${inbox._id}/task`, {
	title: 'Отчёт об ошибке',
	description: '<p>Шаги воспроизведения</p>',
	labels: ['баг'],
	checklist: [{ text: 'Воспроизвести', completed: true }, { text: 'Исправить' }],
})

const browser = await launch()
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
await context.addInitScript(() => localStorage.setItem('kanban-language', 'ru'))
const page = await context.newPage(); watch(page, 'templater')
await page.goto(`${APP}/login`)
await uiLogin(page, email, password)
await page.waitForURL(/\/workspaces/)
await page.goto(`${APP}/workspaces/${board._id}?task=${source._id}`)
const card = page.getByRole('dialog').filter({ has: page.locator('text=Шаги воспроизведения') }).first()
await card.waitFor()
await card.getByRole('button', { name: 'Действия с карточкой' }).click()
await page.getByRole('menuitem', { name: 'Сохранить как шаблон' }).click()
const name = page.getByLabel('Название шаблона')
await name.fill('Баг')
await page.getByRole('button', { name: 'Сохранить шаблон' }).click()
await page.getByText('Шаблон «Баг» сохранён').waitFor()
check('a card is saved as a template', true)
await page.keyboard.press('Escape')
await card.waitFor({ state: 'hidden' })

const column = page.locator(`[data-column-id="${urgent._id}"]`)
await column.getByRole('button', { name: 'Действия со списком «Срочно»' }).click()
await page.getByRole('button', { name: 'Добавить карточку из шаблона' }).click()
const picker = page.getByRole('dialog', { name: 'Шаблоны карточек' })
await picker.waitFor()
check('the picker names the list the card goes to', await picker.getByText('Новая карточка появится в конце списка «Срочно».').isVisible())
await page.screenshot({ path: `${SHOTS}s38-templates.png` })
await picker.getByRole('button', { name: /^Баг Отчёт об ошибке/ }).click()
await picker.waitFor({ state: 'hidden' })
const created = column.getByText('Отчёт об ошибке')
await created.waitFor()
check('the new card lands in the chosen list', await created.isVisible())

const content = await call('GET', `/board/boards/${board._id}/content`)
const lists = content.columns || content
const copy = lists.find((item) => item._id === urgent._id).tasks[0]
// The board carries cards without descriptions; the card brings its own when it opens.
check('the board shows that it has a description', copy.hasDescription === true && copy.description === undefined)
const full = await call('GET', `/board/tasks/${copy._id}`)
check('it has the description and labels', full.description === '<p>Шаги воспроизведения</p>' && copy.labels.join() === 'баг')
check('its checklist starts over', copy.checklist.map((item) => `${item.text}:${item.completed}`).join() === 'Воспроизвести:false,Исправить:false')

// The composer offers the same picker.
await column.getByRole('button', { name: 'Добавить карточку' }).click()
await column.getByRole('button', { name: 'Добавить карточку из шаблона' }).click()
await picker.waitFor()
check('the card composer opens the templates too', true)
await picker.getByRole('button', { name: 'Удалить шаблон Баг' }).click()
await picker.getByText('На этой доске пока нет шаблонов').waitFor()
check('the person who saved a template can delete it', true)

await browser.close()
done()
