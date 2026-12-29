/** The parts beside an application, and how anything on its page brings one of them into view. */
export type DeskKey = 'messages' | 'interviews' | 'offer' | 'scores' | 'notes';

export const DESK_EVENT = 'rolish:desk';

/** Opens that part and scrolls to it. For client code only. */
export const openDeskPart = (to: DeskKey): void => {
  window.dispatchEvent(new CustomEvent(DESK_EVENT, { detail: to }));
};
