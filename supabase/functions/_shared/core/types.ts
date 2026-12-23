/** Colours are 3-bit masks, so mixing light is a bitwise OR: 1 red, 2 green, 4 blue. */
export type Color = number;
/** Travel directions: 0 north, 1 east, 2 south, 3 west. */
export type Dir = 0 | 1 | 2 | 3;

/**
 * m mirror   (2 orientations, both faces reflect)
 * s splitter (2 orientations, reflects and lets light through)
 * w wedge    (4 orientations, joins two neighbouring sides, solid at the back)
 * p prism    (splits red left, green straight, blue right; also recombines)
 */
export type PieceKind = 'm' | 's' | 'w' | 'p';

export interface Rail { axis: 'h' | 'v'; x: number; y: number; len: number }
export interface Piece { t: PieceKind; x: number; y: number; r: number; rail?: Rail; pos?: number }
export interface Source { side: Dir; i: number; c: Color }
export interface Gem { x: number; y: number; c: Color }
export interface Level {
  w: number; h: number;
  src: Source[]; gems: Gem[]; walls: [number, number][]; pieces: Piece[];
  /** Fewest moves that solve the board, found by exhaustive search. */
  par: number;
  /** Move limit, on challenge levels only. */
  lim?: number;
}
/** [piece index, -1] rotates; [piece index, n] slides to rail position n. */
export type Action = [number, number];
export interface BoardState { rot: number[]; pos: number[] }
