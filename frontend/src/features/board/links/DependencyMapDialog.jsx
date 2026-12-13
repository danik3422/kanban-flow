import { ArrowRight, Check, GitFork, Lock } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useI18n } from '../../../i18n'
import { EmptyState, Modal } from '../../../ui'
import { cx } from '../../../ui/utils'
import { BOTTLENECK_AT, dependencyMap, pathOf } from './dependencyMap'
import './dependency-map.css'

const NODE_W = 176
const NODE_H = 66
const GAP_X = 52
const GAP_Y = 14
const PAD = 16

const statusOf = (node) => (node.finished ? 'done' : node.blocked ? 'blocked' : node.blocks.length ? 'ready' : 'open')
const STATUS_ICON = { done: Check, blocked: Lock, ready: ArrowRight, open: null }

/**
 * The board's "waits for" links as a map: chains run left to right, each card after the
 * cards it waits for. Hovering or focusing a card lights up its whole chain; a card that
 * holds up several open cards is marked as a bottleneck. Clicking opens the card.
 */
const DependencyMapDialog = ({ open, onClose, columns, onOpenCard }) => {
	const { t } = useI18n()
	const map = useMemo(() => (open ? dependencyMap(columns) : null), [open, columns])
	const [active, setActive] = useState(null)
	const lit = useMemo(() => (map && active && map.nodes.some((node) => node.id === active) ? pathOf(active, map) : null), [map, active])

	if (!open || !map) return null
	const byId = new Map(map.nodes.map((node) => [node.id, node]))
	const at = (node) => ({ x: PAD + node.layer * (NODE_W + GAP_X), y: PAD + node.row * (NODE_H + GAP_Y) })
	const width = PAD * 2 + Math.max(1, map.layers) * NODE_W + Math.max(0, map.layers - 1) * GAP_X
	const height = PAD * 2 + Math.max(1, map.rows) * NODE_H + Math.max(0, map.rows - 1) * GAP_Y
	const bottlenecks = map.nodes.filter((node) => node.holds >= BOTTLENECK_AT).sort((left, right) => right.holds - left.holds).slice(0, 3)
	const titles = (ids) => ids.map((id) => `«${byId.get(id)?.task.title}»`).join(', ')
	const describe = (node) => [
		`«${node.task.title}», ${node.column?.title || ''}`,
		t(`dependencyMap.status.${statusOf(node)}`),
		node.waitsFor.length && t('dependencyMap.waitsFor', { cards: titles(node.waitsFor) }),
		node.blocks.length && t('dependencyMap.blocks', { cards: titles(node.blocks) }),
	].filter(Boolean).join('. ')

	return (
		<Modal open={open} onClose={onClose} title={t('dependencyMap.title')} description={t('dependencyMap.text')} size='xl' className='dep-map'>
			{map.nodes.length === 0 ? (
				<EmptyState icon={GitFork} title={t('dependencyMap.emptyTitle')} description={t('dependencyMap.emptyText')} />
			) : (
				<>
					<div className='dep-map__summary'>
						<span className='dep-chip'>{t('dependencyMap.links', { count: map.edges.length })}</span>
						<span className={cx('dep-chip', map.waiting && 'dep-chip--warning')}>{t('dependencyMap.waiting', { count: map.waiting })}</span>
						<span className='dep-chip'>{t('dependencyMap.longest', { count: map.longest })}</span>
					</div>
					{bottlenecks.length > 0 && (
						<div className='dep-map__bottlenecks'>
							<span className='dep-map__label'>{t('dependencyMap.bottlenecks')}</span>
							{bottlenecks.map((node) => (
								<button key={node.id} type='button' className='dep-bottleneck' onClick={() => onOpenCard(node.id)} onMouseEnter={() => setActive(node.id)} onMouseLeave={() => setActive(null)} data-i18n-ignore>
									<span className='dep-bottleneck__title'>{node.task.title}</span>
									<span className='dep-bottleneck__count'>{t('dependencyMap.holds', { count: node.holds })}</span>
								</button>
							))}
						</div>
					)}
					<div className='dep-map__scroll' role='group' aria-label={t('dependencyMap.title')}>
						<div className={cx('dep-map__canvas', lit && 'is-tracing')} style={{ width, height }}>
							<svg className='dep-map__edges' width={width} height={height} aria-hidden='true'>
								<defs>
									<marker id='dep-arrow-open' viewBox='0 0 10 10' refX='9' refY='5' markerWidth='7' markerHeight='7' orient='auto-start-reverse'><path d='M0 0 L10 5 L0 10 z' className='dep-arrow dep-arrow--open' /></marker>
									<marker id='dep-arrow-done' viewBox='0 0 10 10' refX='9' refY='5' markerWidth='7' markerHeight='7' orient='auto-start-reverse'><path d='M0 0 L10 5 L0 10 z' className='dep-arrow' /></marker>
								</defs>
								{map.edges.map((edge) => {
									const from = at(byId.get(edge.from))
									const to = at(byId.get(edge.to))
									const x1 = from.x + NODE_W
									const y1 = from.y + NODE_H / 2
									const x2 = to.x - 2
									const y2 = to.y + NODE_H / 2
									// A link across several steps runs along its own row and turns in the last gap.
									const turn = Math.max(x1, x2 - GAP_X)
									const bend = (x2 - turn) / 2
									const onPath = lit?.has(edge.from) && lit?.has(edge.to)
									return (
										<path
											key={`${edge.from}-${edge.to}`}
											d={`M${x1} ${y1} L${turn} ${y1} C${turn + bend} ${y1}, ${x2 - bend} ${y2}, ${x2} ${y2}`}
											className={cx('dep-edge', edge.open ? 'dep-edge--open' : 'dep-edge--done', onPath && 'is-lit')}
											markerEnd={`url(#dep-arrow-${edge.open ? 'open' : 'done'})`}
										/>
									)
								})}
							</svg>
							{map.nodes.map((node) => {
								const position = at(node)
								const status = statusOf(node)
								const Icon = STATUS_ICON[status]
								return (
									<button
										key={node.id}
										type='button'
										className={cx('dep-node', `dep-node--${status}`, node.holds >= BOTTLENECK_AT && 'is-bottleneck', lit && (lit.has(node.id) ? 'is-lit' : 'is-dim'))}
										style={{ left: position.x, top: position.y, width: NODE_W, height: NODE_H }}
										onClick={() => onOpenCard(node.id)}
										onMouseEnter={() => setActive(node.id)}
										onMouseLeave={() => setActive(null)}
										onFocus={() => setActive(node.id)}
										onBlur={() => setActive(null)}
										aria-label={describe(node)}
										data-i18n-ignore
									>
										<span className='dep-node__title'>{node.task.title}</span>
										<span className='dep-node__meta'>
											{Icon && <Icon size={12} aria-hidden='true' />}
											<span className='dep-node__list'>{node.column?.title}</span>
											{node.holds >= BOTTLENECK_AT && <span className='dep-node__holds'>{t('dependencyMap.holds', { count: node.holds })}</span>}
										</span>
									</button>
								)
							})}
						</div>
					</div>
					<ul className='dep-map__legend' aria-label={t('dependencyMap.legend')}>
						{['ready', 'blocked', 'done'].map((status) => (
							<li key={status}><span className={cx('dep-swatch', `dep-swatch--${status}`)} aria-hidden='true' />{t(`dependencyMap.status.${status}`)}</li>
						))}
						<li><span className='dep-swatch dep-swatch--bottleneck' aria-hidden='true' />{t('dependencyMap.bottleneck')}</li>
					</ul>
				</>
			)}
		</Modal>
	)
}

export default DependencyMapDialog
