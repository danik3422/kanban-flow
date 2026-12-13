// Today, more: the plan can be put in order (handle drag or arrow keys), a daily time
// goal fills an inner ring, the evening carries open picks to tomorrow (where they are
// the plan, marked as carried), and the week panel shows my own days.
import { APP, check, createVerifiedUser, done, launch, SHOTS, uiLogin, watch } from '../lib.mjs'

const stamp = Date.now()
const email = `today-more-${stamp}@example.com`
const password = 'Password123!'
const me = await createVerifiedUser({ email, password, name: 'Вера Вечерняя' })
const board = await me.call('POST', '/board/boards', { name: 'Вечер' })
const todo = await me.call('POST', `/board/boards/${board._id}/columns`, { title: 'Сделать', position: 0 })
await me.call('POST', `/board/boards/${board._id}/columns`, { title: 'Готово', position: 1 })
const card = (title) => me.call('POST', `/board/columns/${todo._id}/task`, { title, position: 0, assignees: [me.id], priority: 'urgent' })
const first = await card('Первое')
const second = await card('Второе')
const third = await card('Третье')
const finished = await card('Сделано утром')
await me.call('PATCH', `/board/tasks/${finished._id}`, { completed: true })

const keyOf = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
const now = new Date()
const evening = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 19, 30)
const nextMorning = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 9, 0)
await me.call('PUT', '/board/focus', { day: keyOf(now), items: [first, second, third].map((task) => ({ task: task._id })) })

const browser = await launch()
const context = await browser.newContext({ viewport: { width: 1360, height: 900 } })
await context.addInitScript(() => { localStorage.setItem('kanban-language', 'ru') })
const page = await context.newPage(); watch(page, 'today-more')
await page.clock.setFixedTime(evening)
await page.goto(`${APP}/login`)
await uiLogin(page, email, password)
await page.waitForURL(/\/workspaces/)
await page.goto(`${APP}/today`)
const plan = page.locator('section.fx-plan')
const titles = () => plan.locator('.fx-row__title').allTextContents()
await plan.locator('.fx-row').nth(2).waitFor()

// Order: arrow keys on the handle move a pick and keep focus on it.
const handle = (title) => plan.getByRole('button', { name: new RegExp(`^Переместить «${title}»`) })
await handle('Третье').focus()
await page.keyboard.press('ArrowUp')
await page.keyboard.press('ArrowUp')
await page.waitForTimeout(300)
check('arrow keys move a pick up', JSON.stringify(await titles()) === JSON.stringify(['Третье', 'Первое', 'Второе']), JSON.stringify(await titles()))
check('focus stays on the moved pick', await handle('Третье').evaluate((node) => node === document.activeElement))
check('the move is announced', (await page.locator('.fx-plan [aria-live="polite"]').textContent()).includes('«Третье» теперь 1 из 3'))

// Order: dragging a handle down.
const from = await handle('Третье').boundingBox()
const to = await plan.locator('.fx-row').nth(2).boundingBox()
await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2)
await page.mouse.down()
await page.mouse.move(from.x + from.width / 2, to.y + to.height * 0.8, { steps: 8 })
await page.mouse.up()
await page.waitForTimeout(400)
check('dragging a handle moves a pick', JSON.stringify(await titles()) === JSON.stringify(['Первое', 'Второе', 'Третье']), JSON.stringify(await titles()))
await page.reload(); await plan.locator('.fx-row').nth(2).waitFor()
check('the order is kept', JSON.stringify(await titles()) === JSON.stringify(['Первое', 'Второе', 'Третье']), JSON.stringify(await titles()))

// Time goal: a chip under the greeting opens the menu; the ring gets an inner circle.
check('no goal at first', (await page.locator('.fx-goal').textContent()).includes('Поставить цель по времени'))
await page.locator('.fx-goal').click()
await page.getByRole('menuitemradio', { name: '4 часа' }).click()
await page.locator('.fx-goal.is-set').waitFor()
check('the goal shows progress', /0 мин из 4 часа/.test(await page.locator('.fx-goal').textContent()), await page.locator('.fx-goal').textContent())
check('the ring has a time circle', (await page.locator('.fx-ring.has-goal .fx-ring__time').count()) === 2)
check('the ring names the goal', /Учтено 0 мин из 4 часа/.test(await page.locator('.fx-ring').getAttribute('aria-label')))

// Tick one: the carry offers the two still open.
await plan.getByRole('checkbox', { name: /Первое/ }).click()
const carryButton = plan.getByRole('button', { name: 'Перенести 2 дела на завтра' })
await carryButton.waitFor()
check('the evening offers to carry what is open', true)

// The week: my own days, today with the card finished this morning and the one just ticked.
const week = page.locator('section.fx-week')
await week.waitFor()
check('the week has seven days', (await week.locator('.fx-week__day').count()) === 7)
await page.waitForFunction(() => document.querySelector('.fx-week__day.is-today .fx-week__done')?.textContent === '2')
check('today counts the cards done', true)
check('days are named for screen readers', /: 2 карточки сделаны, 0 мин$/.test(await week.locator('.fx-week__day.is-today').getAttribute('aria-label')), await week.locator('.fx-week__day.is-today').getAttribute('aria-label'))
await page.screenshot({ path: `${SHOTS}s48-evening.png`, fullPage: true })

await carryButton.click()
const carried = plan.getByRole('status').filter({ hasText: '2 дела перенесены на завтра' })
await carried.waitFor()
check('the carry is confirmed', true)
await carried.getByRole('button', { name: 'Отменить' }).click()
await carryButton.waitFor()
check('the carry can be taken back', true)
await carryButton.click()
await carried.waitFor()

// Tomorrow: the carried picks are the plan, marked as carried; today's goal stays.
await page.clock.setFixedTime(nextMorning)
await page.reload()
await plan.locator('.fx-row').nth(1).waitFor()
check('tomorrow opens with the carried picks', JSON.stringify(await titles()) === JSON.stringify(['Второе', 'Третье']), JSON.stringify(await titles()))
check('the plan says it was carried', await plan.getByText('Перенесено со вчера').isVisible())
check('the morning does not offer to carry', !(await plan.locator('.fx-carry').count()))
check('the goal stays', (await page.locator('.fx-goal').textContent()).includes('из 4 часа'))

// Phones: the handle sits at the row start and the page fits.
const mobileContext = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
await mobileContext.addInitScript(() => { localStorage.setItem('kanban-language', 'ru') })
const mobile = await mobileContext.newPage(); watch(mobile, 'today-more-phone')
await mobile.clock.setFixedTime(evening)
await mobile.goto(`${APP}/login`)
await uiLogin(mobile, email, password)
await mobile.waitForURL(/\/workspaces/)
await mobile.goto(`${APP}/today`)
await mobile.locator('section.fx-week').waitFor()
check('the phone page fits', (await mobile.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 0)
await mobile.screenshot({ path: `${SHOTS}s48-phone.png`, fullPage: true })

await browser.close()
done()
