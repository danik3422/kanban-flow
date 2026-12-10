import mongoose from 'mongoose'

// A card filter someone saved on a board under a name. Personal: only its owner sees it.
const savedFilterSchema = new mongoose.Schema(
	{
		user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
		board: { type: mongoose.Schema.Types.ObjectId, ref: 'Board', required: true },
		name: { type: String, required: true, maxlength: 40 },
		filter: {
			type: new mongoose.Schema({
				text: { type: String, default: '' },
				members: { type: [String], default: [] },
				due: { type: [String], default: [] },
				priority: { type: [String], default: [] },
				labels: { type: [String], default: [] },
				blocked: { type: Boolean, default: false },
			}, { _id: false }),
			required: true,
		},
	},
	{ timestamps: true },
)

savedFilterSchema.index({ user: 1, board: 1, createdAt: 1 })
savedFilterSchema.index({ board: 1 })

const SavedFilter = mongoose.model('SavedFilter', savedFilterSchema)
export default SavedFilter
