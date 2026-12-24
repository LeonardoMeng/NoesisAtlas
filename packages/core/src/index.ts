export type { CoreEvent } from "./core-event";
export { buildModelRequest, toModelMessage } from "./context";
export type { BuildModelRequestInput } from "./context";
export { isEvidenceRecord, parseRecordEvidenceArgs } from "./evidence";
export type { EvidenceRecord, RecordEvidenceArgs } from "./evidence";
export {
  EvidenceLog,
  loadAllEvidence,
  loadEvidenceHistory,
  retractEvidence,
} from "./evidence-log";
export { buildInstructions, globalPromptRules } from "./instructions";
export type { Language } from "./instructions";
export { createLearningContextTool } from "./learning-context";
export type { LearningContextToolOptions } from "./learning-context";
export {
  computeMastery,
  daysBetween,
  openMisconceptions,
  progressPercent,
} from "./mastery";
export type {
  Layer,
  LayerMastery,
  MasteryChecks,
  Misconception,
  PointMastery,
} from "./mastery";
export type {
  ModelEvent,
  ModelMessage,
  ModelProvider,
  ModelRequest,
  ModelStreamOptions,
  ToolCall,
  ToolSpec,
} from "./model";
export { createPoint, loadPoints } from "./points";
export type { KeyPoint, Point } from "./points";
export {
  dueTasks,
  firstTask,
  joinTopics,
  layersToPractice,
  nextLayer,
  suggestTask,
} from "./practice";
export type { Task, Topic } from "./practice";
export { createRecordEvidenceTool } from "./record-evidence";
export type { RecordEvidenceToolOptions } from "./record-evidence";
export {
  activeRetractions,
  effectiveEvidence,
  findRetractError,
} from "./retraction";
export type {
  EvidenceHistory,
  RetractArgs,
  Retraction,
  RetractionScope,
} from "./retraction";
export { Session } from "./session";
export type {
  SessionEvent,
  SessionEventDraft,
  SessionEventMeta,
  SessionOptions,
} from "./session";
export { SessionLog } from "./session-log";
export { ToolRegistry } from "./tools";
export type { ToolDefinition, ToolResult } from "./tools";
export { runTurn } from "./turn";
export type { RunTurnInput } from "./turn";
export { InvalidVaultPathError, VaultConflictError } from "./vault";
export type {
  RelPath,
  Revision,
  Vault,
  VaultEntry,
  VaultFile,
} from "./vault";
