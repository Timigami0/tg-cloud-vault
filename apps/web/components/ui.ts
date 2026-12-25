const focus = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400";

export const button = `inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-4 text-sm font-medium disabled:opacity-40 ${focus}`;
export const primary = `${button} bg-sky-500 text-zinc-950 hover:bg-sky-400`;
export const secondary = `${button} bg-zinc-800 text-zinc-100 hover:bg-zinc-700`;
export const danger = `${button} bg-red-600 text-white hover:bg-red-500`;
export const iconButton = `inline-flex size-11 shrink-0 items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100 ${focus}`;
export const checkbox = `size-5 accent-sky-500 ${focus}`;
