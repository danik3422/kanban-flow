import { CalendarDays, ClipboardList, LayoutGrid, Plus, Sunrise, Users } from 'lucide-react'
import { useEffect, useLayoutEffect, useSyncExternalStore } from 'react'
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { useI18n } from '../../i18n'
import { useAuthStore } from '../../store/useAuthStore'
import { getCachedBoards, subscribeBoards } from '../../lib/boardsCache'
import { useBoardPrefs } from '../../store/useBoardPrefs'
import { selectMyOpenTasks, useBoardStats } from '../../store/useBoardStats'
import { Button, IconButton } from '../../ui'
import { cx } from '../../ui/utils'
import BoardTile from '../../features/boards/BoardTile'
import './app-shell.css'
import BrandMark, { LogoMark } from '../../ui/BrandMark'

const MAX_RECENT = 5
const MAX_STARRED = 8
// Between phone and desktop the sidebar shows as a narrow rail of icons.
const RAIL_QUERY = '(max-width: 1023px)'

const subscribeRail = (callback) => {
	const query = window.matchMedia(RAIL_QUERY)
	query.addEventListener('change', callback)
	return () => query.removeEventListener('change', callback)
}
const isRailWidth = () => window.matchMedia(RAIL_QUERY).matches

const NAV_ITEMS = [
	{ key: 'boards', to: '/workspaces', icon: LayoutGrid },
	{ key: 'today', to: '/today', icon: Sunrise },
	{ key: 'myTasks', to: '/my-tasks', icon: ClipboardList },
	{ key: 'calendar', to: '/calendar', icon: CalendarDays },
	{ key: 'team', to: '/team', icon: Users },
]
// Phones: four pages around "+"; Team stays in the side menu.
const BOTTOM_NAV = NAV_ITEMS.filter((item) => ['boards', 'today', 'myTasks', 'calendar'].includes(item.key))

const useNavigationData = (boards) => {
	const authUser = useAuthStore((state) => state.authUser)
	const { starred, recent, load } = useBoardPrefs()
	const loadStats = useBoardStats((state) => state.load)
	const myOpenTasks = useBoardStats(selectMyOpenTasks)

	// Before the first paint, so starred and recent boards never blink in.
	useLayoutEffect(() => {
		load(authUser?._id)
	}, [authUser?._id, load])

	useEffect(() => {
		if (authUser?._id) loadStats()
	}, [authUser?._id, loadStats])

	// Pages pass their boards once loaded; until then the shared cache fills in.
	const cachedBoards = useSyncExternalStore(subscribeBoards, () => getCachedBoards(authUser?._id))
	const list = boards.length ? boards : cachedBoards || []
	const byId = new Map(list.map((board) => [board._id, board]))
	const starredBoards = starred.map((id) => byId.get(id)).filter(Boolean).slice(0, MAX_STARRED)
	const recentBoards = recent
		.map((entry) => byId.get(entry.id))
		.filter((board) => board && !starred.includes(board._id))
		.slice(0, MAX_RECENT)
	return { starredBoards, recentBoards, myOpenTasks, hasBoards: list.length > 0 }
}

/**
 * The app's navigation: a sidebar on desktop (a rail of icons on tablets) and a
 * bottom bar on phones. Pages pass their boards and how to open or create one.
 */
const AppSidebar = ({ boards = [], selectedBoardId, onBoardSelect, onCreateBoard, isCollapsed = false, primaryAction }) => {
	const { t } = useI18n()
	const location = useLocation()
	const navigate = useNavigate()
	const isRail = useSyncExternalStore(subscribeRail, isRailWidth, () => false)
	const collapsed = isCollapsed || isRail
	const { starredBoards, recentBoards, myOpenTasks, hasBoards } = useNavigationData(boards)

	const createBoard = () => (onCreateBoard ? onCreateBoard() : navigate('/workspaces', { state: { createBoard: true } }))
	const isActive = (to) => (to === '/workspaces' ? location.pathname.startsWith('/workspaces') : location.pathname === to)

	const boardLink = (board) => (
		<li key={board._id}>
			<button
				type='button'
				className={cx('app-sidebar__board', selectedBoardId === board._id && 'is-active')}
				onClick={() => onBoardSelect?.(board)}
				aria-current={selectedBoardId === board._id ? 'page' : undefined}
				title={collapsed ? board.name : undefined}
			>
				<BoardTile board={board} size={collapsed ? 28 : 20} />
				<span className='app-sidebar__label' data-i18n-ignore>{board.name}</span>
			</button>
		</li>
	)

	const clearRecent = () => {
		const { recent, setRecent } = useBoardPrefs.getState()
		setRecent([])
		toast.success(t('app.nav.recentCleared'), { action: { label: t('myTasks.undo'), onClick: () => setRecent(recent) } })
	}

	const section = (title, items, action) => items.length > 0 && (
		<div className='app-sidebar__section'>
			<div className='app-sidebar__section-head'>
				<h2 className='app-sidebar__section-title'>{title}</h2>
				{action && !collapsed && (
					<button type='button' className='app-sidebar__section-action' onClick={action.onClick} aria-label={action.label}>
						{action.text}
					</button>
				)}
			</div>
			<ul>{items.map(boardLink)}</ul>
		</div>
	)

	return (
		<>
			<aside className={cx('app-sidebar', collapsed && 'is-collapsed')} aria-label={t('app.nav.label')}>
				<Link to='/workspaces' className='app-sidebar__brand' aria-label={t('common.homeLink')}>
					{collapsed ? <LogoMark size={32} /> : <BrandMark />}
				</Link>
				<nav className='app-sidebar__nav'>
					<ul>
						{NAV_ITEMS.map(({ key, to, icon: Icon }) => (
							<li key={key}>
								<NavLink
									to={to}
									className={() => cx('app-sidebar__link', isActive(to) && 'is-active')}
									aria-current={isActive(to) ? 'page' : undefined}
									title={collapsed ? t(`app.nav.${key}`) : undefined}
								>
									<Icon size={18} aria-hidden='true' />
									<span className='app-sidebar__label'>{t(`app.nav.${key}`)}</span>
									{key === 'myTasks' && myOpenTasks > 0 && (
										<span className='app-sidebar__count' title={t('app.nav.myTasksCount', { count: myOpenTasks })}>
											{myOpenTasks > 99 ? '99+' : myOpenTasks}
										</span>
									)}
								</NavLink>
							</li>
						))}
					</ul>
				</nav>
				<div className='app-sidebar__boards'>
					{section(t('app.nav.starred'), starredBoards)}
					{section(t('app.nav.recent'), recentBoards, { text: t('app.nav.clearRecent'), label: t('app.nav.clearRecentLabel'), onClick: clearRecent })}
					{!collapsed && !starredBoards.length && !recentBoards.length && hasBoards && (
						<p className='app-sidebar__hint'>{t('app.nav.starHint')}</p>
					)}
				</div>
				<div className='app-sidebar__footer'>
					{collapsed ? (
						<IconButton icon={Plus} label={t('app.nav.newBoard')} variant='secondary' onClick={createBoard} />
					) : (
						<Button variant='secondary' size='sm' icon={Plus} block onClick={createBoard}>{t('app.nav.newBoard')}</Button>
					)}
				</div>
			</aside>

			<nav className='app-bottom-nav' aria-label={t('app.nav.label')}>
				{BOTTOM_NAV.slice(0, 2).map(({ key, to, icon: Icon }) => (
					<Link key={key} to={to} className={cx('app-bottom-nav__item', isActive(to) && 'is-active')} aria-current={isActive(to) ? 'page' : undefined}>
						<span className='app-bottom-nav__icon'>
							<Icon size={22} aria-hidden='true' />
							{key === 'myTasks' && myOpenTasks > 0 && <span className='app-bottom-nav__badge' aria-hidden='true'>{myOpenTasks > 9 ? '9+' : myOpenTasks}</span>}
						</span>
						<span className='app-bottom-nav__label'>{t(`app.nav.${key}`)}</span>
					</Link>
				))}
				{/* Pages can give "+" their own meaning, e.g. a new task on the calendar. */}
				<button type='button' className='app-bottom-nav__primary' onClick={primaryAction?.onClick || createBoard} aria-label={primaryAction?.label || t('app.nav.newBoard')}>
					<Plus size={24} aria-hidden='true' />
				</button>
				{BOTTOM_NAV.slice(2).map(({ key, to, icon: Icon }) => (
					<Link key={key} to={to} className={cx('app-bottom-nav__item', isActive(to) && 'is-active')} aria-current={isActive(to) ? 'page' : undefined}>
						<span className='app-bottom-nav__icon'>
							<Icon size={22} aria-hidden='true' />
							{key === 'myTasks' && myOpenTasks > 0 && <span className='app-bottom-nav__badge' aria-hidden='true'>{myOpenTasks > 9 ? '9+' : myOpenTasks}</span>}
						</span>
						<span className='app-bottom-nav__label'>{t(`app.nav.${key}`)}</span>
					</Link>
				))}
			</nav>
		</>
	)
}

export default AppSidebar
