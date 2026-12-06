// Types for desktop/idea-file.mjs, so the TypeScript code and tests can import it.

export const IDEA_FILE_EXTENSION: "dotami-idea";
export const IDEA_FILE_LAYOUT: 1;
export const CATALOGS_VERSION: string;

export type IdeaFileErrorKind = "not-an-idea-file" | "damaged" | "needs-passphrase" | "cannot-decrypt" | "newer-layout" | "content-not-allowed";

export class IdeaFileError extends Error {
  constructor(kind: IdeaFileErrorKind, message: string);
  kind: IdeaFileErrorKind;
  /** For a developer: the path of the first thing wrong in a "content-not-allowed" file. Not for the person's screen. */
  where?: string;
}

/** Plain JSON, as a JSON column holds it. */
export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };

/** The idea itself: each answer of the idea's row the layout carries. Enum names as the app uses them. */
export interface IdeaFileVenture {
  name: string;
  type: string;
  province: string;
  targetRevenueY1: number;
  targetRevenueY3: number;
  structure: string;
  structureSource: string;
  hireFirst: boolean;
  activityTags: string[];
  capitalPurchasePlanned: boolean;
  employmentStatus: string;
  stage: string;
  notes: string;
  goals: string[];
  roadId: string | null;
  roadChosenAt: string | null;
  forkPicks: { [key: string]: JsonValue };
  targetMonth: string | null;
  targetMonthSetAt: string | null;
  lookingFor: string | null;
  lookingForSetAt: string | null;
  notSaid: string[];
  occupationCode: string | null;
  occupationPickedAt: string | null;
  landscapeArea: string | null;
  landscapeAreaSetAt: string | null;
  economicRegion: string | null;
  economicRegionSetAt: string | null;
  createdAt: string;
}

export interface IdeaFileScenarioState {
  activeNodeIds: JsonValue;
  completedNodeIds: JsonValue;
  ghostedNodeIds: JsonValue;
  activeBranches: JsonValue;
}

export interface IdeaFileStepProgress {
  roadId: string;
  stepId: string;
  status: string | null;
  doneWhenIds: string[];
  changes: JsonValue[];
  createdAt: string;
}

export interface IdeaFileFigure {
  kind: string;
  periodStart: string;
  periodEnd: string;
  /** Whole cents as text, so no number is rounded. */
  amountCents: string;
  currency: string;
  sourceKind: string;
  sourceLabel: string;
  sourceRows: number | null;
  taxYear: number | null;
  formLine: string | null;
  roadId: string | null;
  roadStepId: string | null;
  costLineId: string | null;
  amountFrom: string | null;
  status: string;
  editedByPerson: boolean;
  proposedAt: string;
  confirmedAt: string | null;
  retractedAt: string | null;
}

export interface IdeaFileWatchedBusiness {
  nameAsTyped: string;
  url: string | null;
  note: string | null;
  adLinks: JsonValue[];
  addedAt: string;
}

export interface IdeaFileStatement {
  text: string;
  saidAt: string;
  kind: string | null;
}

/** What an idea file holds (`idea.json`), layout 1. */
export interface IdeaFileContent {
  idea: {
    /** The map's own key; how an idea already here is recognised. Null for an idea saved before maps had one. */
    scenarioSeedKey: string | null;
    venture: IdeaFileVenture;
    scenarioState: IdeaFileScenarioState | null;
    stepProgress: IdeaFileStepProgress[];
    figures: IdeaFileFigure[];
    watchedBusinesses: IdeaFileWatchedBusiness[];
    statements: IdeaFileStatement[];
  };
  /** How many things were left out, as counts only: never what they were. */
  leftOut: { links: number; expenseRecords: number; receipts: number; watchedBusinesses: number };
}

export interface IdeaFileHeader {
  layout: 1;
  kind: "idea";
  appVersion: string;
  createdAt: string;
  catalogs: string;
  parts: { path: "idea.json"; bytes: number; sha256: string }[];
  encryption: { cipher: "aes-256-gcm"; kdf: "scrypt"; N: number; r: number; p: number; salt: string; iv: string };
}

export const IDEA_FILE_FIELDS: Readonly<{
  venture: readonly string[];
  scenarioState: readonly string[];
  stepProgress: readonly string[];
  figure: readonly string[];
  watchedBusiness: readonly string[];
  statement: readonly string[];
}>;

export const LEFT_OUT_COLUMNS: Readonly<{
  Venture: Readonly<Record<string, string>>;
  ScenarioState: Readonly<Record<string, string>>;
  StepProgress: Readonly<Record<string, string>>;
  Figure: Readonly<Record<string, string>>;
  WatchedBusiness: Readonly<Record<string, string>>;
  PersonStatement: Readonly<Record<string, string>>;
}>;

export function checkIdeaContent(content: unknown): void;

export function sealIdeaFile(
  content: unknown,
  options: { passphrase?: string; appVersion: string; now?: () => number; catalogs?: string },
): Buffer;

export function writeIdeaFile(
  outFile: string,
  content: unknown,
  options: { passphrase?: string; appVersion: string; now?: () => number; catalogs?: string },
): { bytes: number };

export function readIdeaFile(file: string, options?: { passphrase?: string }): { header: IdeaFileHeader; content: IdeaFileContent };
