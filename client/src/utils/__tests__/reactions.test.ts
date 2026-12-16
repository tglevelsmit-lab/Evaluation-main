import { describe, expect, it } from 'vitest';
import type { LastMessage, LastReaction, Reaction } from '~/types';
import { groupReactions, reactionPreview, withReaction } from '../reactions';

const ann = 'a'.repeat(24);
const bob = 'b'.repeat(24);

describe('withReaction', () => {
	const list: Reaction[] = [{ user: bob, emoji: '👍' }];

	it('adds my reaction next to the others', () => {
		expect(withReaction(list, ann, '❤️')).toEqual([{ user: bob, emoji: '👍' }, { user: ann, emoji: '❤️' }]);
	});
	it('replaces my old reaction: one per person', () => {
		const once = withReaction(list, ann, '❤️');
		expect(withReaction(once, ann, '😂')).toEqual([{ user: bob, emoji: '👍' }, { user: ann, emoji: '😂' }]);
	});
	it('removes only mine with null, and does not change the input', () => {
		const both = withReaction(list, ann, '❤️');
		expect(withReaction(both, ann, null)).toEqual(list);
		expect(withReaction(list, ann, null)).toEqual(list);
		expect(list).toEqual([{ user: bob, emoji: '👍' }]);
	});
});

describe('groupReactions', () => {
	it('groups by emoji in the picker order, with who reacted', () => {
		const groups = groupReactions([{ user: ann, emoji: '😂' }, { user: bob, emoji: '👍' }]);
		expect(groups).toEqual([{ emoji: '👍', users: [bob] }, { emoji: '😂', users: [ann] }]);
	});
	it('counts two people on the same emoji', () => {
		expect(groupReactions([{ user: ann, emoji: '❤️' }, { user: bob, emoji: '❤️' }])).toEqual([{ emoji: '❤️', users: [ann, bob] }]);
	});
	it('is empty without reactions', () => {
		expect(groupReactions([])).toEqual([]);
	});
});

describe('reactionPreview', () => {
	const reaction: LastReaction = { user: bob, emoji: '❤️', messageId: 'm1', preview: 'See you at 10', at: '2026-12-16T10:00:00.000Z' };
	const olderMessage: LastMessage = { content: 'See you at 10', hasAttachments: false, senderId: ann, status: 'read', createdAt: '2026-12-16T09:59:00.000Z' };

	it("shows the partner's first name", () => {
		expect(reactionPreview(reaction, olderMessage, ann, 'Ben Carter')).toBe('Ben reacted ❤️ to "See you at 10"');
	});
	it('says "You" for my own reaction', () => {
		expect(reactionPreview({ ...reaction, user: ann }, olderMessage, ann, 'Ben Carter')).toBe('You reacted ❤️ to "See you at 10"');
	});
	it('gives way to a message that came after the reaction', () => {
		expect(reactionPreview(reaction, { ...olderMessage, createdAt: '2026-12-16T10:01:00.000Z' }, ann, 'Ben')).toBeNull();
	});
	it('handles no reaction and a message without text', () => {
		expect(reactionPreview(null, olderMessage, ann, 'Ben')).toBeNull();
		expect(reactionPreview({ ...reaction, preview: '' }, null, ann, 'Ben')).toBe('Ben reacted ❤️ to a message');
	});
});
