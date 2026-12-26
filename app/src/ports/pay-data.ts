/**
 * A licensed source of pay figures, if Rolish ever has one. There is none today: the pay
 * view rests on what open postings state. A source that is added must name itself, say how
 * many people or postings its range rests on, and allow being shown.
 */
export interface PayDataQuery {
  /** The kind of work, as matching names it: "engineering", "design". */
  family: string;
  /** 0 (internship) to 6 (executive). */
  level: number;
  /** Indian cities in their fixed spelling; empty for a role that is remote within India. */
  cities: string[];
}

export interface LicensedPayRange {
  /** Whole rupees a year. */
  lowInr: number;
  highInr: number;
  sampleSize: number;
  asOf: Date;
  sourceName: string;
  sourceUrl: string;
}

export interface PayDataPort {
  /** Null: the source has nothing for this, or there is no source. */
  findRange(query: PayDataQuery): Promise<LicensedPayRange | null>;
}
