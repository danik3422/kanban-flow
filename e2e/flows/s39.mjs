// Importing a spreadsheet: a CSV with Russian headers and semicolons becomes a board with
// one list per status, labels and due dates; a CSV without a title column is explained.
import fs from 'node:fs'
import { APP, check, createVerifiedUser, done, launch, SHOTS, TMP, uiLogin, watch } from '../lib.mjs'

const email = `importer-${Date.now()}@example.com`
const password = 'Password123!'
const { call } = await createVerifiedUser({ email, password, name: 'Ирина Импортова' })
await call('POST', '/board/boards', { name: 'Первая доска' })

const good = `${TMP}Ремонт.csv`
fs.writeFileSync(good, '﻿Название;Статус;Метки;Срок;Приоритет\nКупить краску;Сделать;магазин;2026-06-01;высокий\nПокрасить стены;Сделать;;;\nВыбрать плитку;Готово;магазин, ванная;;\n')
const bad = `${TMP}пусто.csv`
fs.writeFileSync(bad, 'Foo,Bar\n1,2\n')

const browser = await launch()
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
await context.addInitScript(() => localStorage.setItem('kanban-language', 'ru'))
const page = await context.newPage(); watch(page, 'importer')
await page.goto(`${APP}/login`)
await uiLogin(page, email, password)
await page.waitForURL(/\/workspaces/)
await page.goto(`${APP}/workspaces`)
await page.getByRole('main').getByRole('button', { name: 'Новая доска' }).click()
await page.getByRole('button', { name: 'Переходите с Trello или из таблицы? Импортируйте доску' }).click()
const dialog = page.getByRole('dialog', { name: 'Импорт доски' })
await dialog.waitFor()
check('the import dialog mentions spreadsheets', await dialog.getByText(/Из таблицы: сохраните её как CSV/).isVisible())

const input = dialog.locator('input[type=file]')
await input.setInputFiles(bad)
await dialog.getByText('В этом CSV нет столбца с названиями карточек.', { exact: false }).waitFor()
check('a CSV without titles says what to fix', true)

await input.setInputFiles(good)
await dialog.getByText('Таблица (CSV)').waitFor()
check('the CSV is recognised', true)
check('the board is named after the file', (await dialog.getByLabel('Название доски').inputValue()) === 'Ремонт')
await page.screenshot({ path: `${SHOTS}s39-import.png` })
await dialog.getByRole('button', { name: 'Импортировать доску' }).click()
await page.waitForURL(/\/workspaces\/[a-f0-9]{24}/, { timeout: 15000 })
const boardId = page.url().match(/workspaces\/([a-f0-9]{24})/)[1]
await page.getByText('Покрасить стены').waitFor()
const content = await call('GET', `/board/boards/${boardId}/content`)
const lists = content.columns || content
check('each status becomes a list', lists.map((list) => list.title).join() === 'Сделать,Готово', lists.map((list) => list.title).join())
const paint = lists[0].tasks.find((task) => task.title === 'Купить краску')
check('labels, due date and priority come along', paint.labels.join() === 'магазин' && paint.dueDate.startsWith('2026-06-01') && paint.priority === 'high')
check('a cell with two labels gives two labels', lists[1].tasks[0].labels.join() === 'магазин,ванная')

await browser.close()
done()
