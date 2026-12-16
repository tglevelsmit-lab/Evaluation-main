const toReactionsDto = (reactions = []) => reactions.map((r) => ({ user: String(r.user), emoji: r.emoji }));

// The shape of a message on the wire (REST and sockets use the same one)
const toMessageDto = (m) => {
	const o = typeof m.toObject === 'function' ? m.toObject() : m;
	return {
		_id: String(o._id),
		chat: String(o.chat),
		sender: String(o.sender?._id || o.sender),
		content: o.content || '',
		attachments: o.attachments || [],
		type: o.type || 'text',
		status: o.status,
		reactions: toReactionsDto(o.reactions),
		createdAt: o.createdAt,
	};
};

// Chat.lastReaction on the wire (null when there is none)
const toLastReactionDto = (r) => (r?.user ? { user: String(r.user), emoji: r.emoji, messageId: String(r.message), preview: r.preview || '', at: r.at } : null);

module.exports = { toMessageDto, toReactionsDto, toLastReactionDto };
