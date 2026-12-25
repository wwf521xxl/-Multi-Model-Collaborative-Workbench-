import type { JudgeRuntimeStatus } from './engines';

export interface ReportEvidence {
  manifest: {
    generatedAt?: string;
    codeCommit?: string;
    currentCommit?: string;
    datasetCommit?: string;
    dirtyWorktree?: boolean;
    dataset?: { sha256?: string; records?: number } | null;
  } | null;
  smoke: {
    generatedAt?: string;
    runs?: Array<{
      label: string;
      status: string;
      totalMs?: number;
      totalTokens?: number;
      evaluation?: { score?: number } | null;
      notes?: string[];
    }>;
  } | null;
  realFault: {
    generatedAt?: string;
    note?: string;
    results?: Array<{
      scenario: string;
      status: string;
      errorCode?: string | null;
      httpStatus?: number | null;
      injected?: boolean;
      latencyMs?: number;
    }>;
  } | null;
  a11y: {
    generatedAt?: string;
    axeVersion?: string;
    totalViolations?: number;
    seriousViolations?: number;
    pages?: unknown[];
  } | null;
  manualA11y: {
    generatedAt?: string;
    screenReader?: string;
    login?: {
      initialFocus?: { visible?: boolean };
      submittedWithEnter?: boolean;
      landedPath?: string;
    };
    skipLink?: {
      focused?: { visible?: boolean };
      result?: { mainFocused?: boolean };
    };
    themeToggle?: Array<{ before?: { lab?: string }; after?: { lab?: string; stored?: string } }>;
    quickRun?: {
      found?: boolean;
      traceLogCount?: number;
      traceLogAriaLive?: string | null;
      traceTabAfterKeyboard?: { pressed?: string; logVisible?: boolean };
    };
    charts?: { count?: number; labelled?: number; hasDataTable?: number };
    logsRegion?: { exists?: boolean; tabIndex?: string | null };
    zoom?: Array<{ width?: number; clientWidth?: number; scrollWidth?: number }>;
    reducedMotion?: { prefersReducedMotion?: boolean };
  } | null;
}

export type ReportJudge = JudgeRuntimeStatus | null;
