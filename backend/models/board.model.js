import mongoose from 'mongoose'

const boardModel = new mongoose.Schema(
	{
		name: {
			type: String,
			required: true,
		},
		createdBy: {
			type: mongoose.Schema.Types.ObjectId,
			ref: 'User',
			required: true,
		},
		// The board's labels: a name and a colour. Cards keep label names.
		labels: [{
			name: { type: String, required: true, maxlength: 40 },
			color: { type: String, default: 'gray' },
		}],
		// Card templates: a starting point for cards made again and again. Kept on the board,
		// not as cards, so they never show up in lists, My tasks, the calendar or reminders.
		cardTemplates: [{
			name: { type: String, required: true, maxlength: 60 },
			title: { type: String, required: true, maxlength: 200 },
			description: { type: String, default: '', maxlength: 20000 },
			labels: [{ type: String, maxlength: 40 }],
			checklist: [{ text: { type: String, required: true, maxlength: 300 } }],
			priority: { type: String, enum: ['none', 'low', 'medium', 'high', 'urgent'], default: 'none' },
			estimateMinutes: { type: Number, default: 0, min: 0 },
			createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
		}],
		// "About this board": what it is for, shown in the board menu.
		description: { type: String, default: '', maxlength: 1000 },
		visibility: {
			type: String,
			enum: ['private', 'workspace', 'public'],
			default: 'private',
			index: true,
		},
		publicTokenHash: {
			type: String,
			default: '',
			select: false,
			index: true,
		},
		publicTokenVersion: {
			type: Number,
			default: 0,
		},
		inviteTokenVersion: {
			type: Number,
			default: 0,
		},
		visibilityVersion: {
			type: Number,
			default: 0,
		},
		// A palette key or a photo (see services/boardBackgrounds.service.js); null means the plain theme.
		background: {
			type: new mongoose.Schema({
				type: { type: String, enum: ['gradient', 'color', 'photo', 'upload'], required: true },
				key: String,
				id: String,
				url: String,
				thumb: String,
				color: String,
				author: String,
				authorUrl: String,
				// Where the photo is from (Unsplash, Wikimedia Commons) and its licence, for the credit.
				source: String,
				license: String,
				// How a photo is shown: which point stays in view and the look on top of it.
				adjust: {
					type: new mongoose.Schema({
						x: { type: Number, default: 50 },
						y: { type: Number, default: 50 },
						blur: { type: Number, default: 0 },
						dim: { type: Number, default: 0 },
						brightness: { type: Number, default: 100 },
						saturate: { type: Number, default: 100 },
					}, { _id: false }),
					default: undefined,
				},
			}, { _id: false }),
			default: null,
		},
	},
	{ timestamps: true }
)

boardModel.index({ createdBy: 1 })

/** A board as the web app gets it in updates: card templates travel only with their own requests. */
export const boardUpdateData = (board) => {
	const { cardTemplates: _templates, ...data } = board.toObject()
	return data
}

const Board = mongoose.model('Board', boardModel)
export default Board
