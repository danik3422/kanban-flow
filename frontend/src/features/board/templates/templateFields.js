// What a template gives a new card.

/** The fields a new card takes from a template: a fresh checklist, no dates or people. */
export const cardFieldsFrom = (template) => ({
	description: template.description || '',
	labels: template.labels || [],
	checklist: (template.checklist || []).map(({ text }) => ({ text, completed: false })),
	priority: template.priority || 'none',
	estimateMinutes: template.estimateMinutes || 0,
})
