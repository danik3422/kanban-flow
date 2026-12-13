import { CalendarCheck, Clock3, Hourglass, Link2, PartyPopper, Sparkles, Target } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import AppSidebar from '../app/shell/AppSidebar'
import AppTopbar from '../app/shell/AppTopbar'
import useWorkspaceNavigation from '../app/shell/useWorkspaceNavigation'
import FocusRow from '../features/focus/FocusRow'
import { durationParts, FOCUS_LIMIT, partOfDay, planRows, progressOf, rowKey, suggestions, togglePlan } from '../features/focus/focusModel'
import useFocusDay from '../features/focus/useFocusDay'
import useFocusTimer from '../features/focus/useFocusTimer'
import '../features/focus/focus.css'
import '../features/my-tasks/my-tasks.css'
import { myTaskRows } from '../features/my-tasks/myTaskRows'
import useTaskActions from '../features/my-tasks/useTaskActions'
import { useI18n } from '../i18n'
import { errorText, intlLocale } from '../i18n/translate'
import { axiosInstance } from '../lib/axios'
import { fetchBoardsWithCache } from '../lib/boardsCache'
import { useAuthStore } from '../store/useAuthStore'
import { Alert, Button, EmptyState, Skeleton } from '../ui'
import { cx } from '../ui/utils'

const firstName = (name = '') => name.trim().split(/\s+/)[0] || ''

/** A ring that fills as the day's plan gets done. */
const ProgressRing = ({ done, total, label }) => {
	const share = total ? done / total : 0
	const radius = 26
	const length = 2 * Math.PI * radius
	return (
		<div className={cx('fx-ring', total > 0 && done === total && 'is-complete')} role='img' aria-label={label}>
			<svg viewBox='0 0 64 64' aria-hidden='true'>
				<circle className='fx-ring__track' cx='32' cy='32' r={radius} />
				<circle className='fx-ring__fill' cx='32' cy='32' r={radius} strokeDasharray={length} strokeDashoffset={length * (1 - share)} />
			</svg>
			<span className='fx-ring__text' aria-hidden='true'><strong>{done}</strong>/{total}</span>
		</div>
	)
}

/** Linked cards in the side panel: what waits for me, or what holds me up. */
const LinkCard = ({ icon: Icon, title, hint, items, renderLine, onOpen, tone }) => (
	<section className={cx('fx-panel', tone && `fx-panel--${tone}`)}>
		<h2 className='fx-panel__title'><Icon size={16} aria-hidden='true' />{title}<span className='fx-panel__count'>{items.length}</span></h2>
		{items.length ? (
			<ul className='fx-links'>
				{items.map((item) => (
					<li key={item._id}>
						<button type='button' className='fx-link' onClick={() => onOpen(item)} data-i18n-ignore>
							<span className='fx-link__title'>{item.title}</span>
							<span className='fx-link__line'>{renderLine(item)}</span>
						</button>
					</li>
				))}
			</ul>
		) : <p className='fx-panel__empty'>{hint}</p>}
	</section>
)

const Today = () => {
	const { t, language } = useI18n()
	const navigate = useNavigate()
	const authUser = useAuthStore((state) => state.authUser)
	const [boards, setBoards] = useState([])
	const [tasks, setTasks] = useState([])
	const [tasksLoaded, setTasksLoaded] = useState(false)
	const [tasksError, setTasksError] = useState('')
	const { isSidebarOpen, setIsSidebarOpen, isSidebarCollapsed, setIsSidebarCollapsed } = useWorkspaceNavigation()
	const { range, focus, error: focusError, reload, savePlan } = useFocusDay()

	const loadTasks = () => axiosInstance.get('/board/my-tasks')
		.then(({ data }) => { setTasks(Array.isArray(data) ? data : []); setTasksError('') })
		.catch((error) => setTasksError(errorText(error, 'myTasks.loadError')))
		.finally(() => setTasksLoaded(true))

	useEffect(() => {
		fetchBoardsWithCache(authUser?._id).then(setBoards).catch(() => setBoards([]))
		loadTasks()
	}, [authUser?._id])

	const actions = useTaskActions({ setTasks, onChanged: reload })
	const timer = useFocusTimer({ running: focus?.summary?.running, onChange: reload })

	const rows = useMemo(() => myTaskRows(tasks), [tasks])
	const plan = useMemo(() => focus?.plan || [], [focus?.plan])
	const picked = useMemo(() => planRows(plan, rows), [plan, rows])
	const suggested = useMemo(() => suggestions(rows, plan, range.day), [rows, plan, range.day])
	const progress = progressOf(picked)
	const full = plan.length >= FOCUS_LIMIT
	const loading = !tasksLoaded || !focus
	const hour = new Date().getHours()
	const evening = hour >= 17
	const dateText = new Intl.DateTimeFormat(intlLocale(language), { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date())
	const name = firstName(authUser?.name)

	const byGroup = {
		overdue: suggested.filter((row) => row.dueDate && row.dueDate.slice(0, 10) < range.day),
		today: suggested.filter((row) => row.dueDate && row.dueDate.slice(0, 10) === range.day),
		important: suggested.filter((row) => !row.dueDate),
	}
	const blockedRows = rows.filter((row) => row.kind === 'card' && !row.isDone && focus?.blockers?.[row._id])
	const time = durationParts(focus?.summary?.seconds || 0)
	const timeText = time.hours ? t('focus.hoursMinutes', time) : t('focus.minutes', { minutes: time.minutes })
	const doneToday = focus?.summary?.done || []

	const toggle = (row) => savePlan(togglePlan(plan, row))
	const openLinked = (item) => item.board?._id && navigate(`/workspaces/${item.board._id}`, { state: { notificationTaskId: item._id } })

	const renderGroup = (key, list) => list.length > 0 && (
		<div className={cx('fx-group', key === 'overdue' && 'fx-group--danger')} key={key}>
			<h3 className='fx-group__title'>{t(`focus.groups.${key}`)}<span>{list.length}</span></h3>
			<ul className='fx-list'>
				{list.map((row) => <FocusRow key={rowKey(row)} row={row} mode='suggestion' actions={actions} onAdd={toggle} addDisabled={full} />)}
			</ul>
		</div>
	)

	return (
		<div className='workspace-shell'>
			<AppSidebar
				isOpen={isSidebarOpen}
				onClose={() => setIsSidebarOpen(false)}
				boards={boards}
				selectedBoardId={null}
				onBoardSelect={(item) => navigate(`/workspaces/${item._id}`)}
				onCreateBoard={() => navigate('/workspaces', { state: { createBoard: true } })}
				isCollapsed={isSidebarCollapsed}
			/>
			<main className='workspace-main'>
				<AppTopbar isSidebarCollapsed={isSidebarCollapsed} onSidebarCollapse={() => setIsSidebarCollapsed((value) => !value)}>
					<span className='app-topbar__title'>{t('focus.title')}</span>
				</AppTopbar>
				<div className='app-page fx-page'>
					<header className='fx-hero'>
						<div className='fx-hero__text'>
							<p className='fx-hero__date'>{dateText}</p>
							<h1 className='fx-hero__title'>{name ? t(`focus.greeting.${partOfDay(hour)}`, { name }) : t('focus.title')}</h1>
							<p className='fx-hero__lead'>
								{loading ? t('focus.loading') : picked.length
									? (progress.done === progress.total ? t('focus.leadDone') : t('focus.leadProgress', { count: progress.total - progress.done }))
									: t('focus.leadEmpty')}
							</p>
						</div>
						<ProgressRing done={progress.done} total={picked.length} label={t('focus.progress', { done: progress.done, total: picked.length })} />
					</header>

					{(focusError || tasksError) && (
						<Alert tone='danger' className='fx-alert'>
							{focusError || tasksError}
							<Button size='sm' variant='secondary' onClick={() => { reload(); loadTasks() }}>{t('focus.retry')}</Button>
						</Alert>
					)}

					<div className='fx-layout'>
						<div className='fx-main'>
							<section className='fx-card fx-plan' aria-labelledby='fx-plan-title'>
								<div className='fx-card__head'>
									<h2 id='fx-plan-title' className='fx-card__title'><Target size={18} aria-hidden='true' />{t('focus.planTitle')}</h2>
									<span className='fx-slots' aria-label={t('focus.slots', { count: plan.length, limit: FOCUS_LIMIT })}>
										{Array.from({ length: FOCUS_LIMIT }, (_, index) => <span key={index} className={cx(index < plan.length && 'is-used', index < progress.done && 'is-done')} />)}
									</span>
								</div>
								{loading ? (
									<div className='fx-skeleton'><Skeleton height={52} /><Skeleton height={52} /></div>
								) : picked.length ? (
									<ul className='fx-list'>
										{picked.map((row) => <FocusRow key={rowKey(row)} row={row} mode='plan' actions={actions} timer={timer} onRemove={toggle} />)}
									</ul>
								) : (
									<div className='fx-empty'>
										<span className='fx-empty__icon' aria-hidden='true'><Sparkles size={22} /></span>
										<p className='fx-empty__title'>{t('focus.emptyTitle')}</p>
										<p className='fx-empty__text'>{t('focus.emptyText', { limit: FOCUS_LIMIT })}</p>
									</div>
								)}
								{picked.length > 0 && progress.done === progress.total && (
									<p className='fx-celebrate'><PartyPopper size={16} aria-hidden='true' />{t('focus.allDone')}</p>
								)}
							</section>

							<section className='fx-card' aria-labelledby='fx-suggest-title'>
								<div className='fx-card__head'>
									<h2 id='fx-suggest-title' className='fx-card__title'><CalendarCheck size={18} aria-hidden='true' />{t('focus.suggestTitle')}</h2>
									{full && <span className='fx-card__note'>{t('focus.planFull')}</span>}
								</div>
								{loading ? (
									<div className='fx-skeleton'><Skeleton height={44} /><Skeleton height={44} /><Skeleton height={44} /></div>
								) : suggested.length ? (
									<>{renderGroup('overdue', byGroup.overdue)}{renderGroup('today', byGroup.today)}{renderGroup('important', byGroup.important)}</>
								) : (
									<EmptyState className='fx-empty-state' icon={CalendarCheck} title={t('focus.nothingDue')} description={t('focus.nothingDueText')} action={<Button size='sm' variant='secondary' onClick={() => navigate('/my-tasks')}>{t('focus.openMyTasks')}</Button>} />
								)}
							</section>
						</div>

						<aside className='fx-side'>
							<section className={cx('fx-panel fx-summary', evening && 'is-evening')} aria-labelledby='fx-summary-title'>
								<h2 id='fx-summary-title' className='fx-panel__title'><Clock3 size={16} aria-hidden='true' />{evening ? t('focus.eveningTitle') : t('focus.summaryTitle')}</h2>
								<div className='fx-stats'>
									<div className='fx-stat'><strong>{doneToday.length}</strong><span>{t('focus.doneCount', { count: doneToday.length })}</span></div>
									<div className='fx-stat'><strong>{timeText}</strong><span>{t('focus.tracked')}</span></div>
								</div>
								{doneToday.length > 0 ? (
									<ul className='fx-done'>
										{doneToday.slice(0, 6).map((item) => <li key={item._id}><button type='button' className='fx-done__item' onClick={() => openLinked(item)} data-i18n-ignore>{item.title}</button></li>)}
									</ul>
								) : <p className='fx-panel__empty'>{evening ? t('focus.eveningEmpty') : t('focus.summaryEmpty')}</p>}
							</section>
							<LinkCard
								icon={Hourglass}
								tone='accent'
								title={t('focus.waitingTitle')}
								hint={t('focus.waitingEmpty')}
								items={focus?.waiting || []}
								onOpen={openLinked}
								renderLine={(item) => t('focus.waitingLine', { cards: item.waiting.map((card) => `«${card.title}»`).join(', ') })}
							/>
							<LinkCard
								icon={Link2}
								tone='warning'
								title={t('focus.blockedTitle')}
								hint={t('focus.blockedEmpty')}
								items={blockedRows.map((row) => ({ _id: row._id, title: row.title, board: row.column?.board, blockers: focus.blockers[row._id] }))}
								onOpen={openLinked}
								renderLine={(item) => t('focus.blockedLine', { cards: item.blockers.map((card) => (card.people?.length ? `«${card.title}» (${card.people.join(', ')})` : `«${card.title}»`)).join(', ') })}
							/>
						</aside>
					</div>
				</div>
			</main>
		</div>
	)
}

export default Today
