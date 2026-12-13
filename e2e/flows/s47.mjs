// Today's focus: a start page for the day. Due and overdue work is suggested, up to five
// things go on the plan (kept after a reload), ticking one fills the ring and the day's
// summary, the card's timer runs from the plan, and the side panel shows what waits on
// me and what holds me up. Phones reach it from the bottom bar.
import { APP, check, createVerifiedUser, done, launch, uiLogin, watch } from '../lib.mjs'

const stamp = Date.now()
const email = `today-${stamp}@example.com`
const password = 'Password123!'
const me = await createVerifiedUser({ email, password, name: 'Тая Сегодняшняя' })
const mate = await createVerifiedUser({ email: `mate-${stamp}@example.com`, password, name: 'Митя Коллегин' })
const board = await me.call('POST', '/board/boards', { name: 'Запуск' })
const invite = await me.call('POST', `/board/boards/${board._id}/invites`, { email: `mate-${stamp}@example.com`, role: 'member' })
await mate.call('POST', `/board/invites/${new URL(invite.inviteUrl).pathname.split('/').pop()}/accept`)
const todo = await me.call('POST', `/board/boards/${board._id}/columns`, { title: 'Сделать', position: 0 })
await me.call('POST', `/board/boards/${board._id}/columns`, { title: 'Готово', position: 1 })
const key = (days) => { const d = new Date(); d.setDate(d.getDate() + days); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
const card = (title, fields = {}) => me.call('POST', `/board/columns/${todo._id}/task`, { title, position: 0, assignees: [me.id], ...fields })
const late = await card('Отчёт за неделю', { dueDate: key(-2) })
const api = await card('API платежей', { dueDate: key(0), priority: 'high' })
await card('Созвон с дизайнером', { dueDate: key(0) })
await card('Срочный баг', { priority: 'urgent' })
await card('Когда-нибудь', { dueDate: key(10) })
for (const title of ['Первое лишнее', 'Второе лишнее']) await card(title, { dueDate: key(0) })
const ui = await me.call('POST', `/board/columns/${todo._id}/task`, { title: 'Экран оплаты', position: 0, assignees: [mate.id] })
await me.call('PATCH', `/board/tasks/${ui._id}`, { blockedBy: [api._id] })
const design = await me.call('POST', `/board/columns/${todo._id}/task`, { title: 'Макет письма', position: 0, assignees: [mate.id] })
await me.call('PATCH', `/board/tasks/${late._id}`, { blockedBy: [design._id] })

const browser = await launch()
const context = await browser.newContext({ viewport: { width: 1360, height: 900 } })
await context.addInitScript(() => { localStorage.setItem('kanban-language', 'ru'); localStorage.setItem('kh:whats-new-seen', '9999-12-31') })
const page = await context.newPage(); watch(page, 'today')
await page.goto(`${APP}/login`)
await uiLogin(page, email, password)
await page.waitForURL(/\/workspaces/)

// The sidebar leads to Today.
await page.locator('.app-sidebar').getByRole('link', { name: 'Сегодня' }).click()
await page.waitForURL(/\/today$/)
await page.locator('.fx-hero').waitFor()
check('the greeting uses the first name', /Тая/.test(await page.locator('.fx-hero__title').textContent()))
const plan = page.locator('section.fx-plan')
const suggestions = page.locator('section', { has: page.getByRole('heading', { name: 'Стоит сделать сегодня' }) })
await suggestions.getByRole('heading', { name: /Просрочено/ }).waitFor()
check('an empty plan explains itself', await plan.getByText('Пока ничего не выбрано').isVisible())
check('overdue work is suggested first', (await suggestions.locator('.fx-row__title').first().textContent()) === 'Отчёт за неделю')
const suggested = await suggestions.locator('.fx-row__title').allTextContents()
check('due today and urgent undated work is suggested', suggested.includes('API платежей') && suggested.includes('Срочный баг'))
check('later work and other people’s cards are not', !suggested.includes('Когда-нибудь') && !suggested.includes('Экран оплаты'))

// Pick: the plan keeps its order and survives a reload.
const add = (title) => suggestions.getByRole('button', { name: `Добавить «${title}» в план на сегодня` }).click()
await add('API платежей')
await add('Срочный баг')
await add('Отчёт за неделю')
await plan.locator('.fx-row').nth(2).waitFor()
check('picked things move to the plan in order', JSON.stringify(await plan.locator('.fx-row__title').allTextContents()) === JSON.stringify(['API платежей', 'Срочный баг', 'Отчёт за неделю']))
await page.reload(); await plan.locator('.fx-row').nth(2).waitFor()
check('the plan is kept after a reload', (await plan.locator('.fx-row').count()) === 3)

// Five is the limit.
await add('Созвон с дизайнером')
await add('Первое лишнее')
await plan.locator('.fx-row').nth(4).waitFor()
check('the plan says when it is full', await suggestions.getByText('План полон: пяти достаточно').isVisible())
check('nothing more can be added', await suggestions.getByRole('button', { name: 'План полон: пяти достаточно' }).first().isDisabled())

// Take one out again.
await plan.getByRole('button', { name: 'Убрать «Первое лишнее» из плана на сегодня' }).click()
await page.waitForTimeout(300)
check('a pick can be taken off the plan', (await plan.locator('.fx-row').count()) === 4)

// Timer from the plan.
await plan.getByRole('button', { name: 'Запустить таймер для «API платежей»' }).click()
const stop = plan.getByRole('button', { name: 'Остановить таймер для «API платежей»' })
await stop.waitFor()
await page.waitForTimeout(1300)
check('the running timer counts on the row', /0:0[1-9]/.test(await stop.textContent()))
await plan.getByRole('button', { name: 'Запустить таймер для «Срочный баг»' }).click()
await plan.getByRole('button', { name: 'Остановить таймер для «Срочный баг»' }).waitFor()
check('starting another timer stops the first', await plan.getByRole('button', { name: 'Запустить таймер для «API платежей»' }).isVisible())
await plan.getByRole('button', { name: 'Остановить таймер для «Срочный баг»' }).click()
await plan.getByRole('button', { name: 'Запустить таймер для «Срочный баг»' }).waitFor()

// Before it is done, my card holds the teammate's card up.
const waitingPanel = page.locator('section.fx-panel', { has: page.getByRole('heading', { name: /Ждут от вас/ }) })
check('what waits on me names the card it holds up', (await waitingPanel.locator('.fx-link').textContent()).includes('Задерживает «Экран оплаты»'))

// Tick one done: ring, slots and the day's summary follow.
await plan.getByRole('checkbox', { name: /API платежей/ }).click()
await page.locator('.fx-ring[aria-label="Сделано 1 из 4 на сегодня"]').waitFor()
check('ticking fills the ring', true)
const summary = page.locator('section.fx-summary')
await summary.getByRole('button', { name: 'API платежей' }).waitFor()
check('the finished card shows in the day’s summary', (await summary.locator('.fx-stat strong').first().textContent()) === '1')

// Links: what waits on me, what holds me up.
const waiting = page.locator('section.fx-panel', { has: page.getByRole('heading', { name: /Ждут от вас/ }) })
const holding = page.locator('section.fx-panel', { has: page.getByRole('heading', { name: /Вас держит/ }) })
check('finished work no longer holds others up', await waiting.getByText('Ни одна ваша карточка никого не задерживает.').isVisible())
check('what holds me up names the card and its person', (await holding.locator('.fx-link').textContent()).includes('«Макет письма» (Митя Коллегин)'))

// Phones: Today sits in the bottom bar, the page fits the width.
const mobileContext = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
await mobileContext.addInitScript(() => { localStorage.setItem('kanban-language', 'ru'); localStorage.setItem('kh:whats-new-seen', '9999-12-31') })
const mobile = await mobileContext.newPage(); watch(mobile, 'today-phone')
await mobile.goto(`${APP}/login`)
await uiLogin(mobile, email, password)
await mobile.waitForURL(/\/workspaces/)
await mobile.locator('.app-bottom-nav').getByRole('link', { name: 'Сегодня' }).tap()
await mobile.waitForURL(/\/today$/)
await mobile.locator('section.fx-plan .fx-row').nth(3).waitFor()
check('phones show the same plan', (await mobile.locator('section.fx-plan .fx-row').count()) === 4)
check('the page fits the phone', (await mobile.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 0)

await browser.close()
done()
