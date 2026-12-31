import { abroadNamesOf } from './abroad';
import { indiaNamesOf } from './location';

/** What else a place is called, to find it by: "bangalore", "usa", "uae". Safe in the browser. */
export const otherNamesOf = (place: string): string => indiaNamesOf(place) || abroadNamesOf(place);
