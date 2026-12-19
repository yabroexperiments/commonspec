/**
 * commontarget — target profiles for physical and platform outputs.
 *
 * One profile per (product, machine), four stages each:
 * hints · conform · validate · package. See `src/types.ts` for the
 * contract and `src/profiles/<target>/` for each profile.
 */
export type {
  TargetSpec,
  TargetProfile,
  EngineHints,
  GenerationHints,
  ValidateOptions,
  ValidationSeverity,
  ValidationIssue,
  ValidationStatus,
  ValidationReport,
} from "./types.js";

export * from "./profiles/line-sticker/index.js";
