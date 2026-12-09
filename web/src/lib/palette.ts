// Chart colours (validated with the dataviz skill). The values live as tokens in app/globals.css
// (Hallmark floor rule 1: no colour literal outside the token block); these are var() references.
export const SERIES = [1, 2, 3, 4, 5, 6, 7, 8].map((i) => `var(--series-${i})`);
export const STATUS = { good: "var(--status-good)", warning: "var(--status-warning)", serious: "var(--status-serious)", critical: "var(--status-critical)", neutral: "var(--status-neutral)" };
export const TAG = { GREEN: "var(--tag-green)", YELLOW: "var(--tag-yellow)", RED: "var(--tag-red)" };
