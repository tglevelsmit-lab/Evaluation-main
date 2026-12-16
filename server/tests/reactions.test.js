const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startTestServer } = require('./helpers');

let t, ann, bob, cat, chatId, otherChatId;
const msgId = '65f0000000000000000000a1';
const catMsgId = '65f0000000000000000000a2';

const react = (socket, payload) => new Promise((r) => socket.emit('reactMessage', payload, r));
const reactionsOf = async (token, id = msgId, chat = chatId) =>
	(await t.api('GET', `/messages/${chat}`, { token })).body.messages.find((m) => m._id === id).reactions;

before(async () => {
	t = await startTestServer();
	[ann, bob, cat] = [await t.register('Ann'), await t.register('Bob'), await t.register('Cat')];
	chatId = (await t.api('POST', '/chats', { token: ann.token, body: { userId: bob.user._id } })).body.chat._id;
	otherChatId = (await t.api('POST', '/chats', { token: cat.token, body: { userId: ann.user._id } })).body.chat._id;
	const [a, c] = [await t.socketFor(ann.token), await t.socketFor(cat.token)];
	await new Promise((r) => a.emit('newMessage', { chatId, message: 'react to me', _id: msgId }, r));
	await new Promise((r) => c.emit('newMessage', { chatId: otherChatId, message: 'cat and ann only', _id: catMsgId }, r));
});
after(() => t.stop());

test('a new message has no reactions', async () => {
	assert.deepEqual(await reactionsOf(ann.token), []);
});

test('a reaction reaches both people live and is still there after a reload', async () => {
	const [a, b] = [await t.socketFor(ann.token), await t.socketFor(bob.token)];
	const toAnn = t.waitFor(a, 'messageReaction');
	const toBob = t.waitFor(b, 'messageReaction');
	const ack = await react(b, { chatId, messageId: msgId, emoji: '👍' });
	assert.equal(ack.ok, true);

	const reactions = [{ user: bob.user._id, emoji: '👍' }];
	const [gotAnn, gotBob] = [await toAnn, await toBob]; // Bob's other open apps stay in step too
	for (const got of [gotAnn, gotBob]) assert.deepEqual({ chatId: got.chatId, messageId: got.messageId, reactions: got.reactions }, { chatId, messageId: msgId, reactions });
	assert.deepEqual(await reactionsOf(ann.token), reactions);
});

test('one reaction per person: reacting again replaces it, and both people can react', async () => {
	const [a, b] = [await t.socketFor(ann.token), await t.socketFor(bob.token)];
	await react(b, { chatId, messageId: msgId, emoji: '😂' });
	await react(b, { chatId, messageId: msgId, emoji: '😂' }); // same again: still one
	const ack = await react(a, { chatId, messageId: msgId, emoji: '😂' });
	assert.deepEqual(ack.reactions, [
		{ user: bob.user._id, emoji: '😂' },
		{ user: ann.user._id, emoji: '😂' },
	]);
	assert.equal((await reactionsOf(bob.token)).length, 2);
});

test('emoji: null removes only my reaction', async () => {
	const b = await t.socketFor(bob.token);
	const ack = await react(b, { chatId, messageId: msgId, emoji: null });
	assert.equal(ack.ok, true);
	assert.deepEqual(await reactionsOf(bob.token), [{ user: ann.user._id, emoji: '😂' }]);
	// removing a reaction I don't have is harmless
	assert.equal((await react(b, { chatId, messageId: msgId, emoji: null })).ok, true);
});

test('reactions do not change the message status or the chat order', async () => {
	const before = (await t.api('GET', '/chats', { token: bob.token })).body.chats[0];
	const b = await t.socketFor(bob.token);
	await react(b, { chatId, messageId: msgId, emoji: '❤️' });
	const afterReact = (await t.api('GET', '/chats', { token: bob.token })).body.chats[0];
	assert.equal(afterReact.lastActivityAt, before.lastActivityAt);
	assert.equal(afterReact.lastMessage.status, before.lastMessage.status);
});

test('an emoji outside the allowed set is refused', async () => {
	const b = await t.socketFor(bob.token);
	for (const emoji of ['🍕', 'hello', '', { $set: 1 }, ['👍']]) {
		const ack = await react(b, { chatId, messageId: msgId, emoji });
		assert.equal(ack.ok, false, `accepted ${JSON.stringify(emoji)}`);
	}
	assert.equal((await reactionsOf(bob.token)).find((r) => r.user === bob.user._id).emoji, '❤️');
});

test('an outsider cannot react, even with a chat id of their own', async () => {
	const c = await t.socketFor(cat.token);
	const a = await t.socketFor(ann.token);
	let leaked = false;
	a.once('messageReaction', () => (leaked = true));

	assert.equal((await react(c, { chatId, messageId: msgId, emoji: '👍' })).ok, false); // not in Ann and Bob's chat
	assert.equal((await react(c, { chatId: otherChatId, messageId: msgId, emoji: '👍' })).ok, false); // message is from another chat
	await new Promise((r) => setTimeout(r, 100));
	assert.equal(leaked, false);
	assert.equal((await reactionsOf(ann.token)).some((r) => r.user === cat.user._id), false);
});

test('bad or unknown ids are refused', async () => {
	const b = await t.socketFor(bob.token);
	assert.equal((await react(b, { chatId, messageId: 'nope', emoji: '👍' })).ok, false);
	assert.equal((await react(b, { chatId, messageId: '65f0000000000000000000ff', emoji: '👍' })).ok, false);
	assert.equal((await react(b, { chatId: 'nope', messageId: msgId, emoji: '👍' })).ok, false);
	assert.equal((await react(b, {})).ok, false);
});

test('a participant can react to a message in their other chat', async () => {
	const a = await t.socketFor(ann.token);
	const c = await t.socketFor(cat.token);
	const toCat = t.waitFor(c, 'messageReaction');
	assert.equal((await react(a, { chatId: otherChatId, messageId: catMsgId, emoji: '🙏' })).ok, true);
	assert.equal((await toCat).messageId, catMsgId);
	assert.deepEqual(await reactionsOf(cat.token, catMsgId, otherChatId), [{ user: ann.user._id, emoji: '🙏' }]);
});

test('the chat list shows the newest reaction, and removing it clears the preview', async () => {
	const b = await t.socketFor(bob.token);
	const a = await t.socketFor(ann.token);
	const live = t.waitFor(a, 'messageReaction');
	await react(b, { chatId, messageId: msgId, emoji: '😮' });
	const event = await live;
	assert.equal(event.lastReaction.user, bob.user._id);
	assert.equal(event.lastReaction.emoji, '😮');
	assert.equal(event.lastReaction.messageId, msgId);
	assert.equal(event.lastReaction.preview, 'react to me');

	const chatInList = async (token) => (await t.api('GET', '/chats', { token })).body.chats.find((c) => c._id === chatId);
	assert.deepEqual((await chatInList(ann.token)).lastReaction, event.lastReaction); // same after a reload

	// Ann removing *her* reaction does not clear Bob's preview
	await react(a, { chatId, messageId: msgId, emoji: null });
	assert.equal((await chatInList(ann.token)).lastReaction.user, bob.user._id);
	// Bob removing the reaction the preview shows clears it
	const cleared = t.waitFor(a, 'messageReaction');
	await react(b, { chatId, messageId: msgId, emoji: null });
	assert.equal((await cleared).lastReaction, null);
	assert.equal((await chatInList(bob.token)).lastReaction, null);
});

test('reactions are rate limited per person, without slowing down anyone else', async () => {
	const dan = await t.register('Dan');
	const danChat = (await t.api('POST', '/chats', { token: dan.token, body: { userId: ann.user._id } })).body.chat._id;
	const danMsg = '65f0000000000000000000a3';
	const [d1, d2] = [await t.socketFor(dan.token), await t.socketFor(dan.token)]; // two tabs share one allowance
	await new Promise((r) => d1.emit('newMessage', { chatId: danChat, message: 'spam?', _id: danMsg }, r));

	const acks = await Promise.all(Array.from({ length: 30 }, (_, i) => react(i % 2 ? d1 : d2, { chatId: danChat, messageId: danMsg, emoji: i % 3 ? '👍' : '❤️' })));
	assert.equal(acks.filter((x) => x.ok).length, 20);
	assert.match(acks.find((x) => !x.ok).error, /slow down/);

	// Ann is not affected by Dan's limit
	const a = await t.socketFor(ann.token);
	assert.equal((await react(a, { chatId: danChat, messageId: danMsg, emoji: '😂' })).ok, true);
});
