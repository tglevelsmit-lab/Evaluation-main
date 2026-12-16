import { REACTION_EMOJIS, type LastMessage, type LastReaction, type Reaction, type ReactionEmoji } from '~/types';

/** The list with `user`'s reaction set to `emoji` (or removed when null): at most one reaction per person */
export const withReaction = (reactions: Reaction[], user: string, emoji: ReactionEmoji | null): Reaction[] => {
	const others = reactions.filter((r) => r.user !== user);
	return emoji ? [...others, { user, emoji }] : others;
};

/** Reactions grouped by emoji, in the picker's order, without empty groups */
export const groupReactions = (reactions: Reaction[]) =>
	REACTION_EMOJIS.map((emoji) => ({ emoji, users: reactions.filter((r) => r.emoji === emoji).map((r) => r.user) })).filter((g) => g.users.length);

/**
 * The chat-list line for the newest reaction, e.g. `You reacted ❤️ to "See you"`.
 * null when there is none, or when a message came after it (then the message is the newer news).
 */
export const reactionPreview = (lastReaction: LastReaction | null | undefined, lastMessage: LastMessage | null | undefined, me: string, partnerName: string) => {
	if (!lastReaction) return null;
	if (lastMessage && new Date(lastMessage.createdAt).getTime() > new Date(lastReaction.at).getTime()) return null;
	const who = lastReaction.user === me ? 'You' : partnerName.split(' ')[0] || 'Someone';
	return `${who} reacted ${lastReaction.emoji} to ${lastReaction.preview ? `"${lastReaction.preview}"` : 'a message'}`;
};
