/**
 * Raised by one with every change of the database that this code needs. When older code would do harm
 * there, `oldest` in public/oldest.json follows, in a later release: every phone below it stops saving
 * and asks for the update (oldest.ts). Never raise `oldest` above this, or nobody can go on.
 */
export const VERSION = 1;
