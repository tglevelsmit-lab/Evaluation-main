import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type RefObject } from 'react';
import { MdOutlineAddReaction } from 'react-icons/md';
import { REACTION_EMOJIS, type Reaction, type ReactionEmoji } from '~/types';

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
		// out of the picker (closing it) or open a link inside the bubble
		onTouchEnd: (e: React.TouchEvent) => fired.current && e.preventDefault(),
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
	onToggle: (emoji: ReactionEmoji | null) => void;
	disabled?: boolean;
}

/** The emojis under a bubble, each with how many people chose it. Tapping one adds it as mine, or removes it if it is mine. */
export const ReactionSummary = ({ reactions, me, partnerName, onToggle, disabled }: ReactionSummaryProps) => {
	if (!reactions.length) return null;
	const mine = reactions.find((r) => r.user === me)?.emoji ?? null;
	const groups = REACTION_EMOJIS.map((emoji) => ({ emoji, people: reactions.filter((r) => r.emoji === emoji) })).filter((g) => g.people.length);

	return (
		<div className='relative z-10 -mt-2 mx-2 flex flex-wrap gap-1'>
			{groups.map(({ emoji, people }) => {
				const names = people.map((p) => (p.user === me ? 'You' : partnerName)).join(', ');
				const isMine = mine === emoji;
				return (
					<button
						key={emoji}
						type='button'
						disabled={disabled}
						onClick={() => onToggle(isMine ? null : emoji)}
						title={`${names}${isMine ? ' (tap to remove)' : ''}`}
						aria-label={`${emoji} ${people.length}: ${names}. ${isMine ? 'Remove my reaction' : `React with ${emoji}`}`}
						aria-pressed={isMine}
						className={`flex h-6 items-center gap-0.5 rounded-full border px-1.5 text-sm leading-none shadow-sm transition disabled:cursor-default ${
							isMine ? 'border-purple-300 bg-purple-50' : 'border-gray-200 bg-white hover:bg-gray-50'
						}`}
					>
						<span>{emoji}</span>
						{people.length > 1 && <span className='text-[11px] font-medium text-gray-600'>{people.length}</span>}
					</button>
				);
			})}
		</div>
	);
};
