import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type RefObject } from 'react';
import { MdOutlineAddReaction } from 'react-icons/md';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from '~/components/ui/dropdown-menu';
import { REACTION_EMOJIS, type Reaction, type ReactionEmoji } from '~/types';
import { groupReactions } from '~/utils/reactions';

const LONG_PRESS_MS = 450;

/**
 * Touch screens have no hover: holding a bubble opens the picker instead. A small move (scrolling) cancels it.
 * One instance serves a whole list: the handler gets the element that was held (read its data-* attributes).
 */
export const useLongPress = (onLongPress: (el: HTMLElement) => void) => {
	const timer = useRef<ReturnType<typeof setTimeout>>();
	const start = useRef({ x: 0, y: 0 });
	const fired = useRef(false);
	const cancel = () => clearTimeout(timer.current);
	useEffect(() => cancel, []);

	return {
		onPointerDown: (e: PointerEvent) => {
			fired.current = false;
			if (e.pointerType === 'mouse') return;
			start.current = { x: e.clientX, y: e.clientY };
			const el = e.currentTarget as HTMLElement;
			cancel();
			timer.current = setTimeout(() => {
				fired.current = true;
				navigator.vibrate?.(10);
				onLongPress(el);
			}, LONG_PRESS_MS);
		},
		onPointerMove: (e: PointerEvent) => {
			if (Math.hypot(e.clientX - start.current.x, e.clientY - start.current.y) > 10) cancel();
		},
		onPointerUp: cancel,
		onPointerCancel: cancel,
		// Android opens its own menu on a long press: ours replaces it
		onContextMenu: (e: React.MouseEvent) => fired.current && e.preventDefault(),
		// Lifting the finger after a long press must not send the usual mouse events and click: they would move focus
		// out of the picker (closing it) or open a link inside the bubble. If the finger moved and the page is scrolling, the
		// event can't be cancelled (and no click follows a scroll anyway), so only cancel when the browser allows it.
		onTouchEnd: (e: React.TouchEvent) => fired.current && e.cancelable && e.preventDefault(),
		onClickCapture: (e: React.MouseEvent) => {
			if (!fired.current) return;
			fired.current = false;
			e.preventDefault();
			e.stopPropagation();
		},
	};
};

interface ReactionMenuProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	/** my current reaction on this message */
	mine: ReactionEmoji | null;
	onPick: (emoji: ReactionEmoji | null) => void;
	/** which side of the bubble the picker lines up with: the sender's side */
	align: 'start' | 'end';
	/** the scrolling message list: the picker opens below the bubble when there is no room above */
	boundaryRef: RefObject<HTMLElement>;
}

/** The smiley button next to a bubble and the row of emojis it opens. Picking my current emoji again removes it. */
export const ReactionMenu = ({ open, onOpenChange, mine, onPick, align, boundaryRef }: ReactionMenuProps) => {
	const triggerRef = useRef<HTMLButtonElement>(null);
	const pickerRef = useRef<HTMLDivElement>(null);
	const [below, setBelow] = useState(false);

	// Flip below the bubble before the first paint if the picker would be cut off at the top of the list
	useLayoutEffect(() => {
		if (!open) return setBelow(false);
		const picker = pickerRef.current?.getBoundingClientRect();
		const boundary = boundaryRef.current?.getBoundingClientRect();
		if (picker && boundary && picker.top < boundary.top) setBelow(true);
	}, [open, boundaryRef]);

	// Focus my current emoji (or the first) so the keyboard can pick right away
	useEffect(() => {
		if (!open) return;
		const buttons = pickerRef.current?.querySelectorAll<HTMLButtonElement>('button');
		buttons?.[Math.max(0, REACTION_EMOJIS.indexOf(mine as ReactionEmoji))]?.focus({ preventScroll: true });
	}, [open]); // eslint-disable-line react-hooks/exhaustive-deps

	// Close on a click or tap anywhere else
	useEffect(() => {
		if (!open) return;
		const onPointerDown = (e: globalThis.PointerEvent) => {
			const target = e.target as Node;
			if (!pickerRef.current?.contains(target) && !triggerRef.current?.contains(target)) onOpenChange(false);
		};
		document.addEventListener('pointerdown', onPointerDown);
		return () => document.removeEventListener('pointerdown', onPointerDown);
	}, [open, onOpenChange]);

	const close = () => {
		onOpenChange(false);
		triggerRef.current?.focus({ preventScroll: true });
	};

	const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
		if (e.key === 'Escape') {
			e.preventDefault();
			return close();
		}
		if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
		e.preventDefault();
		const buttons = Array.from(pickerRef.current?.querySelectorAll<HTMLButtonElement>('button') ?? []);
		const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
		buttons[(at + (e.key === 'ArrowRight' ? 1 : -1) + buttons.length) % buttons.length]?.focus();
	};

	return (
		<>
			<button
				ref={triggerRef}
				type='button'
				aria-label='React to message'
				title='React'
				aria-haspopup='true'
				aria-expanded={open}
				onClick={() => onOpenChange(!open)}
				className={`flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full text-gray-400 transition hover:bg-purple-50 hover:text-purple-700 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-400 group-hover:opacity-100 [@media(hover:none)]:hidden ${
					open ? 'opacity-100' : 'opacity-0'
				}`}
			>
				<MdOutlineAddReaction size={18} />
			</button>
			{open && (
				<div
					ref={pickerRef}
					role='toolbar'
					aria-label='Pick a reaction'
					onKeyDown={onKeyDown}
					onBlur={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && e.relatedTarget !== triggerRef.current && onOpenChange(false)}
					className={`absolute z-30 flex items-center gap-0.5 rounded-full border border-gray-200 bg-white p-1 shadow-lg animate-in fade-in-0 zoom-in-95 ${
						below ? 'top-full mt-1' : 'bottom-full mb-1'
					} ${align === 'end' ? 'right-0' : 'left-0'}`}
				>
					{REACTION_EMOJIS.map((emoji) => (
						<button
							key={emoji}
							type='button'
							aria-label={mine === emoji ? `Remove ${emoji} reaction` : `React with ${emoji}`}
							aria-pressed={mine === emoji}
							onClick={() => {
								onPick(mine === emoji ? null : emoji);
								close();
							}}
							className={`flex h-9 w-9 items-center justify-center rounded-full text-xl transition hover:scale-110 hover:bg-gray-100 focus-visible:bg-gray-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-400 ${
								mine === emoji ? 'bg-purple-100' : ''
							}`}
						>
							{emoji}
						</button>
					))}
				</div>
			)}
		</>
	);
};

interface ReactionSummaryProps {
	reactions: Reaction[];
	me: string;
	partnerName: string;
	onRemove: () => void;
	/** which side the list opens on: the sender's side */
	align: 'start' | 'end';
	disabled?: boolean;
}

/** The emojis under a bubble with their counts. Tapping it lists who reacted; my own line removes my reaction. */
export const ReactionSummary = ({ reactions, me, partnerName, onRemove, align, disabled }: ReactionSummaryProps) => {
	if (!reactions.length) return null;
	const groups = groupReactions(reactions);
	const label = groups.map((g) => `${g.emoji} ${g.users.length}`).join(', ');
	// mine first, like the "tap to remove" line in other chat apps
	const people = [...reactions].sort((a, b) => Number(b.user === me) - Number(a.user === me));

	return (
		<DropdownMenu>
			<DropdownMenuTrigger asChild disabled={disabled}>
				<button
					type='button'
					aria-label={`Reactions: ${label}. Show who reacted`}
					className='relative z-10 -mt-2 mx-2 flex h-6 items-center gap-1 rounded-full border border-gray-200 bg-white px-1.5 text-sm leading-none shadow-sm transition hover:bg-gray-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-400 disabled:cursor-default'
				>
					{groups.map(({ emoji, users }) => (
						<span key={emoji} className='flex items-center gap-0.5'>
							<span>{emoji}</span>
							{users.length > 1 && <span className='text-[11px] font-medium text-gray-600'>{users.length}</span>}
						</span>
					))}
				</button>
			</DropdownMenuTrigger>
			<DropdownMenuContent align={align} className='w-60 rounded-xl border-gray-200 bg-white p-1.5 shadow-lg'>
				<DropdownMenuLabel className='text-xs font-medium text-gray-500'>
					{reactions.length} {reactions.length === 1 ? 'reaction' : 'reactions'}
				</DropdownMenuLabel>
				{people.map((r) =>
					r.user === me ? (
						<DropdownMenuItem key={r.user} onSelect={onRemove} className='cursor-pointer gap-3 rounded-lg px-2.5 py-2 focus:bg-purple-50'>
							<span className='text-lg leading-none'>{r.emoji}</span>
							<span className='flex flex-col'>
								<span className='font-medium text-gray-900'>You</span>
								<span className='text-xs text-gray-500'>Tap to remove</span>
							</span>
						</DropdownMenuItem>
					) : (
						<div key={r.user} className='flex items-center gap-3 px-2.5 py-2 text-sm'>
							<span className='text-lg leading-none'>{r.emoji}</span>
							<span className='font-medium text-gray-900'>{partnerName}</span>
						</div>
					)
				)}
			</DropdownMenuContent>
		</DropdownMenu>
	);
};
