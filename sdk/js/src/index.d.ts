export interface AudithonClientOptions {
  /** API key `aud_...` creada en Account Settings → CI/CD → API Keys. */
  apiKey: string;
  /** Host de Audithon sin `/api/v1`. Default: https://audithon.dev */
  baseUrl?: string;
  /** Timeout por request en ms. Default: 150000. */
  timeoutMs?: number;
  /** Inyección de fetch para tests/runtimes alternativos. */
  fetchImpl?: typeof fetch;
}

export interface AudithonErrorDetails {
  status?: number;
  code?: string | null;
  body?: unknown;
}

export class AudithonError extends Error {
  status: number;
  code: string | null;
  body: unknown;
  constructor(message: string, details?: AudithonErrorDetails);
}

export type AuditSeverity = 'critical' | 'high' | 'medium' | 'low';
export type AuditPillar =
  | 'performance'
  | 'security'
  | 'codeQuality'
  | 'uxAndAuth'
  | 'finOpsAndScaling';

export interface AuditFinding {
  id: string;
  pillar: AuditPillar;
  severity: AuditSeverity;
  ruleId: string;
  title: string;
  description: string;
  filePath: string;
  redactedEvidence?: string;
  route?: string;
  isAutoFixable?: boolean;
}

export interface ScoreBreakdown {
  global: number;
  performance: number;
  security: number;
  codeQuality: number;
  uxAndAuth: number;
  finOpsAndScaling: number;
  activeHardCaps?: string[];
}

export interface AuditRecord {
  auditId: string;
  status: 'queued' | 'active' | 'completed' | 'failed';
  url: string;
  appVersion: string;
  scoreBreakdown?: ScoreBreakdown;
  findings?: AuditFinding[];
  routeResults?: Array<Record<string, unknown>>;
  posture?: Record<string, unknown>;
  ownerId?: string | null;
  createdAt?: string;
  completedAt?: string;
  [key: string]: unknown;
}

export interface QueuedAudit {
  auditId: string;
  status: 'queued' | 'active' | 'completed' | 'failed';
  queuePosition?: number;
  estimatedWaitMs?: number;
  [key: string]: unknown;
}

export interface CreateAuditInput {
  url: string;
  mode?: 'public' | 'authenticated';
  waitSeconds?: number;
  scopePaths?: string[];
  checks?: Array<{
    name: string;
    path: string;
    assertions: Array<Record<string, unknown>>;
  }>;
  checkIds?: string[];
  webhookUrl?: string;
  simulationPreset?: string;
  [key: string]: unknown;
}

export interface GateEvaluationInput {
  auditId: string;
  minScoreThreshold?: number;
  failOnSecretLeak?: boolean;
  failOnDenialOfWallet?: boolean;
  failOnSeverePerformanceRegression?: boolean;
}

export interface GateEvaluation {
  auditId: string;
  appVersion: string;
  passed: boolean;
  globalScore: number;
  minScoreThreshold: number;
  activeHardCaps?: string[];
  blockingReasons: string[];
  evaluatedAt: string;
}

export interface PlaywrightSpec {
  auditId: string;
  fileName: string;
  language: string;
  framework: string;
  specContent: string;
}

export class AudithonClient {
  constructor(options: AudithonClientOptions);
  apiKey: string;
  baseUrl: string;
  timeoutMs: number;

  request<T = unknown>(
    path: string,
    options?: {
      method?: string;
      body?: unknown;
      query?: Record<string, string | number | boolean | undefined>;
      responseType?: 'json' | 'text';
    }
  ): Promise<T>;

  createAudit(input: CreateAuditInput): Promise<AuditRecord | QueuedAudit>;
  getAudit(auditId: string): Promise<AuditRecord>;
  waitForAudit(
    auditId: string,
    options?: { timeoutSeconds?: number; pollIntervalSeconds?: number }
  ): Promise<AuditRecord>;
  evaluateGate(input: GateEvaluationInput): Promise<GateEvaluation>;
  getReportMarkdown(auditId: string): Promise<string>;
  getPlaywrightTests(auditId: string): Promise<PlaywrightSpec>;
}
