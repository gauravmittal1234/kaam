/**
 * Where a browser keeps what was practised or picked. A pack that is written again gets a new
 * key, so old answers are not counted for it.
 */
export const keyOf = (prepId: number, writtenAt: Date | string | null, what: 'said' | 'ask') =>
  `prep.${prepId}.${writtenAt ? new Date(writtenAt).getTime() : 0}.${what}`;
