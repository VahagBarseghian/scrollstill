export interface Options {
  /** Address of the images, with ### for the number: "house/1280/###.webp" */
  frames?: string;
  /** The same, for phones */
  small?: string;
  count?: number;
  /** Part of the scroll, from 0 to 0.4, during which each end holds. 0.06 if left out */
  hold?: number;
  /** Milliseconds that the picture takes to catch up with the finger. 90 if left out, 0 for none */
  glide?: number;
  /** Megabytes of decoded images. 96 if left out */
  memory?: number;
  /** Images fetched at the same time. 4 if left out */
  parallel?: number;
}
export interface Sequence {
  readonly progress: number;
  readonly frame: number;
  readonly decoded: number;
  /** Back to the two stills, with nothing left in memory */
  stop(): void;
}
/** Null when the two stills stay: the visitor asks for less motion or fewer bytes, or the markup lacks something */
export function scrollstill(section: HTMLElement, options?: Options): Sequence | null;
export function start(root?: ParentNode): void;
export function order(count: number): number[];
export function frameAt(progress: number, count: number, hold?: number): number;
export function allowance(megabytes: number, width: number, height: number, count: number): number;
declare global { interface HTMLElementEventMap { scrollstill: CustomEvent<{ progress: number; frame: number; decoded: number; most: number }> } }
