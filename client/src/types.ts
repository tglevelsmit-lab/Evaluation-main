export interface User {
	_id: string;
	name: string;
	email?: string;
	avatarUrl?: string;
	about?: string;
	lastSeenAt?: string | null;
}

export type MessageStatus = 'sending' | 'failed' | 'sent' | 'delivered' | 'read';

export interface Attachment {
	url: string;
	name?: string;
	kind?: 'image' | 'video' | 'audio' | 'file';
	mimetype?: string;
	size?: number;
}

/** The emojis the server accepts (same list as REACTION_EMOJIS in server/src/models/message.model.js) */
export const REACTION_EMOJIS = ['👍', '❤️', '😂', '😮', '😢', '🙏'] as const;
export type ReactionEmoji = (typeof REACTION_EMOJIS)[number];

export interface Reaction {
	/** the user id of whoever reacted */
	user: string;
	emoji: ReactionEmoji;
}

export interface Message {
	_id: string;
	chat: string;
	/** the sender's user id */
	sender: string;
	content: string;
	attachments?: Attachment[];
	type?: 'text';
	status: MessageStatus;
	/** at most one per person */
	reactions?: Reaction[];
	createdAt: string;
}

export interface Partner extends User {
	online?: boolean;
}

export interface LastMessage {
	_id?: string;
	content: string;
	hasAttachments: boolean;
	senderId: string;
	status: MessageStatus;
	createdAt: string;
}

/** The newest reaction in a chat, for the chat-list preview */
export interface LastReaction {
	user: string;
	emoji: ReactionEmoji;
	messageId: string;
	/** start of the message's text ('📎 Attachment' for a file) */
	preview: string;
	at: string;
}

/** Payload of the `messageReaction` socket event */
export interface ReactionEvent {
	chatId: string;
	messageId: string;
	reactions: Reaction[];
	lastReaction: LastReaction | null;
}

export interface ChatSummary {
	_id: string;
	partner: Partner | null;
	lastActivityAt: string;
	lastReaction?: LastReaction | null;
	lastMessage?: LastMessage | null;
	unreadCount?: number;
}
