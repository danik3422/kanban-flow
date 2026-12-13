import mongoose from 'mongoose'

import { archivable } from './archivable.js'

const taskSchema = new mongoose.Schema(
	{
		title: {
			type: String,
			required: true,
		},
		description: {
			type: String,
			default: '',
		},
		dueDate: {
			type: Date,
			default: null,
		},
		// When assignees were reminded that the due date is close (cleared when it changes).
		dueReminderSentAt: { type: Date, default: null },
		startReminderSentAt: { type: Date, default: null },
		column: {
			type: mongoose.Schema.Types.ObjectId,
			ref: 'Column',
			required: true,
		},
		position: {
			type: Number,
			default: 0,
		},
		assignees: [
			{
				type: mongoose.Schema.Types.ObjectId,
				ref: 'User',
			},
		],
		labels: {
			type: [String],
			default: [],
		},
		// Each item can be a small task of its own: someone to do it and a day it is due.
		// Items with an assignee show up in that person's "My tasks".
		checklist: [
			{
				text: { type: String, required: true },
				completed: { type: Boolean, default: false },
				assignee: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
				dueDate: { type: Date, default: null },
				// When its person was reminded that the date is close (cleared when the date
				// or the person changes).
				reminderSentAt: { type: Date, default: null },
			},
		],
		// Cards on the same board this one waits for ("blocked by"); the other direction,
		// "blocks", is read from the cards that list this one. See services/cardLinks.service.js.
		blockedBy: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Task' }],
		priority: {
			type: String,
			enum: ['none', 'low', 'medium', 'high', 'urgent'],
			default: 'none',
		},
		// Total of finished time entries (see TimeEntry); kept here for the card face.
		trackedSeconds: { type: Number, default: 0 },
		// Older single shared timer, superseded by per-person time entries.
		timerStartedAt: { type: Date, default: null },
		estimateMinutes: { type: Number, default: 0, min: 0 },
		startDate: { type: Date, default: null },
		// Marked done on the card itself (the round checkbox), wherever it sits.
		completed: { type: Boolean, default: false },
		completedAt: { type: Date, default: null },
		cover: {
			type: new mongoose.Schema({
				type: { type: String, enum: ['color', 'photo'], required: true },
				id: String,
				key: String,
				license: String,
				url: String,
				thumb: String,
				color: String,
				author: String,
				authorUrl: String,
				source: String,
				// strip: a band above the title; full: the photo or colour fills the card.
				size: { type: String, enum: ['strip', 'full'], default: 'strip' },
			}, { _id: false }),
			default: null,
		},
		attachments: [{
			kind: { type: String, enum: ['link', 'image', 'file'], default: 'link' },
			// Links and pictures have an address; documents have a storage key instead and are
			// downloaded through the API (services/documentStorage.service.js).
			url: { type: String, required() { return this.kind !== 'file' } },
			key: { type: String },
			size: { type: Number },
			name: { type: String, default: '' },
			addedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
			createdAt: { type: Date, default: Date.now },
		}],
		// People who follow the card: they hear about comments and moves.
		watchers: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
		// A repeating card (services/recurrence.service.js): when it is completed, the next one
		// of the series is created with the next due date and takes the rule over.
		repeat: {
			type: new mongoose.Schema({
				frequency: { type: String, enum: ['daily', 'weekdays', 'weekly', 'monthly', 'yearly'], required: true },
				interval: { type: Number, default: 1, min: 1, max: 99 },
				days: { type: [Number], default: undefined },
				dayOfMonth: { type: Number, min: 1, max: 31 },
				until: { type: String, default: null },
			}, { _id: false }),
			default: null,
		},
		// Set by an app that created the card while offline: sending it twice makes one card.
		clientId: { type: String, default: undefined },
		// The card created when this one was completed, so un-completing it can take it back.
		repeatedTo: { type: mongoose.Schema.Types.ObjectId, ref: 'Task', default: null },
	},
	{ timestamps: true },
)

// Archived together with its list (restored with it), rather than on its own.
taskSchema.add({ archivedWithColumn: { type: Boolean, default: false } })
taskSchema.plugin(archivable)

taskSchema.index({ column: 1, position: 1 })
taskSchema.index({ assignees: 1 })
// My tasks lists checklist items assigned to me; deleting a card frees the cards it blocked.
taskSchema.index({ 'checklist.assignee': 1 }, { sparse: true })
// Checklist reminders scan items due in the next day.
taskSchema.index({ 'checklist.dueDate': 1 }, { sparse: true })
taskSchema.index({ blockedBy: 1 }, { sparse: true })
taskSchema.index({ clientId: 1 }, { sparse: true })
// Due-date reminders scan cards due in the next day; the calendar and my tasks read a
// board's cards in a date window.
taskSchema.index({ dueDate: 1 })
taskSchema.index({ column: 1, dueDate: 1 })

const Task = mongoose.model('Task', taskSchema)
export default Task
