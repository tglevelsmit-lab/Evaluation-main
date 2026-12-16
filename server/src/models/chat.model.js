const { Schema, model } = require('mongoose');

// A one-to-one conversation. `pairKey` ("<smallerId>:<largerId>") makes a pair of people have exactly one chat,
// even if both press "new chat" at the same moment.
// The newest reaction in the chat, for the chat-list preview ("Ben reacted ❤️ to "…""). Removing that reaction clears it.
const lastReactionSchema = new Schema(
	{
		user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
		emoji: { type: String, required: true },
		message: { type: Schema.Types.ObjectId, ref: 'Message', required: true },
		// a short copy of the message text, so the chat list needs no extra lookup
		preview: { type: String, maxlength: 80, default: '' },
		at: { type: Date, required: true },
	},
	{ _id: false }
);

const chatSchema = new Schema(
	{
		participants: {
			type: [{ type: Schema.Types.ObjectId, ref: 'User' }],
			validate: [(v) => v.length === 2, 'A chat has exactly two participants'],
		},
		pairKey: { type: String, required: true, unique: true },
		// Bumped on every new message: the chat list is sorted by it
		lastActivityAt: { type: Date, default: Date.now },
		lastReaction: { type: lastReactionSchema, default: null },
	},
	{ timestamps: true }
);

chatSchema.index({ participants: 1, lastActivityAt: -1 });

chatSchema.statics.makePairKey = (a, b) => [String(a), String(b)].sort().join(':');

module.exports = model('Chat', chatSchema);
