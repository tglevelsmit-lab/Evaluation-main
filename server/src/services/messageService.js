const mongoose = require('mongoose');
const Chat = require('../models/chat.model');
const Message = require('../models/message.model');
const { toMessageDto, toReactionsDto, toLastReactionDto } = require('../utils/messageDto');
const { emitToUser, isOnline } = require('../socket/realtime');
const { otherParticipant } = require('../utils/chatAccess');

const STATUS_RANK = { sent: 0, delivered: 1, read: 2 };
const PREVIEW_LENGTH = 60;

/**
 * Saves a message and delivers it live.
 *  - `id`: the id the sender's app made up, so the sender, the database and the receiver all use the same one (and a retry
 *    of the same message can't be saved twice)
 *  - the sender's other open apps get `messageSent` (the sending app uses it to show the first tick),
 *    the receiver's apps get `newMessageReceived`
 */
const createMessage = async ({ chat, senderId, id, content = '', attachments = [] }) => {
	const _id = id && mongoose.isValidObjectId(id) ? new mongoose.Types.ObjectId(id) : new mongoose.Types.ObjectId();

	let message = await Message.findById(_id);
	if (message) {
		// A retry of a message that was already saved: nothing new to store, tell the sender again
		if (String(message.sender) !== String(senderId)) throw new Error('Message id already used');
	} else {
		message = await Message.create({ _id, chat: chat._id, sender: senderId, content, attachments });
		await Chat.updateOne({ _id: chat._id }, { $set: { lastActivityAt: message.createdAt } });
	}

	const dto = toMessageDto(message);
	const receiverId = otherParticipant(chat, senderId);
	emitToUser(senderId, 'messageSent', dto);
	emitToUser(receiverId, 'newMessageReceived', dto);
	return { message, dto };
};

/** Moves messages forward to `status` (never backwards) and tells their senders. Returns the ids that changed. */
const advanceStatus = async ({ chatId, receiverId, messageIds, status }) => {
	const filter = {
		chat: chatId,
		sender: { $ne: receiverId },
		status: { $in: Object.keys(STATUS_RANK).filter((s) => STATUS_RANK[s] < STATUS_RANK[status]) },
	};
	if (messageIds) filter._id = { $in: messageIds.filter((id) => mongoose.isValidObjectId(id)) };

	const rows = await Message.find(filter, { _id: 1, sender: 1 }).lean();
	if (!rows.length) return [];
	await Message.updateMany({ _id: { $in: rows.map((r) => r._id) } }, { $set: { status } });

	const bySender = new Map();
	for (const row of rows) {
		const key = String(row.sender);
		bySender.set(key, [...(bySender.get(key) || []), String(row._id)]);
	}
	for (const [senderId, ids] of bySender) {
		emitToUser(senderId, 'messages_status', { chatId: String(chatId), messageIds: ids, status });
	}
	return rows.map((r) => String(r._id));
};

/** Keeps Chat.lastReaction in step with a reaction that was just set or removed. Returns the chat's lastReaction now. */
const updateLastReaction = async ({ chatId, user, message, emoji }) => {
	const options = { new: true, projection: { lastReaction: 1 } };
	if (emoji) {
		const preview = message.content ? message.content.slice(0, PREVIEW_LENGTH) : message.attachments?.length ? '📎 Attachment' : '';
		const lastReaction = { user, emoji, message: message._id, preview, at: new Date() };
		return (await Chat.findByIdAndUpdate(chatId, { $set: { lastReaction } }, options).lean())?.lastReaction ?? null;
	}
	// Only clear it if the preview was showing the reaction that was just removed
	const cleared = await Chat.findOneAndUpdate({ _id: chatId, 'lastReaction.user': user, 'lastReaction.message': message._id }, { $set: { lastReaction: null } }, options).lean();
	return cleared ? null : (await Chat.findById(chatId, { lastReaction: 1 }).lean())?.lastReaction ?? null;
};

/**
 * Sets (or with `emoji: null`, removes) `userId`'s reaction on a message of `chat`, and tells both people.
 * One update does "drop my old reaction, add the new one", so a person never has two reactions on a message,
 * even when two of their apps react at the same moment. Returns the message's reactions, or null if the message is not in this chat.
 * The chat's `lastReaction` (chat-list preview) follows: set to this reaction, or cleared if it was this reaction being removed.
 */
const setReaction = async ({ chat, userId, messageId, emoji }) => {
	const user = new mongoose.Types.ObjectId(String(userId));
	const others = { $filter: { input: { $ifNull: ['$reactions', []] }, cond: { $ne: ['$$this.user', user] } } };
	const message = await Message.findOneAndUpdate(
		{ _id: messageId, chat: chat._id },
		[{ $set: { reactions: emoji ? { $concatArrays: [others, [{ user, emoji }]] } : others } }],
		{ new: true, projection: { reactions: 1, content: 1, attachments: 1 } }
	).lean();
	if (!message) return null;

	const lastReaction = await updateLastReaction({ chatId: chat._id, user, message, emoji });
	// The whole list, not a diff: whichever event arrives last is right, so apps can't drift apart
	const reactions = toReactionsDto(message.reactions);
	const payload = { chatId: String(chat._id), messageId: String(message._id), reactions, lastReaction: toLastReactionDto(lastReaction) };
	chat.participants.forEach((p) => emitToUser(p, 'messageReaction', payload));
	return reactions;
};

module.exports = { createMessage, advanceStatus, setReaction, isOnline };
