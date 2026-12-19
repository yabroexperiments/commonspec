/**
 * The four-stage target-profile contract.
 *
 * A "target" is somewhere a generated image has to end up as a file a
 * machine or a platform will accept: a LINE Creators Market ZIP, a PES
 * stitch file for an embroidery machine, a 300 DPI print PNG for a POD
 * vendor. Every target is ONE profile against ONE `TargetSpec`, with
 * four stages:
 *
 *   hints()    spec → prompt fragments + engine params. The ONLY link to
 *              image generation, and it flows one way (into the model).
 *   conform()  pixels → machine-ready artifact. Deterministic.
 *   validate() pure: deliverable → report with stable codes.
 *   package()  artifacts → hand-off form (ZIP, signed URL, PES on USB).
 *
 * Package stance (same as commonpod): PURE BUFFERS IN, PURE BUFFERS OUT.
 * No storage, no DB, no network, no logging. The consuming app owns all
 * I/O: it downloads the inputs, calls these stages, uploads the outputs.
 *
 * Decision record: yabro-hq
 * docs/company/decisions/2026-12-19-target-profile-package-for-physical-outputs.md
 */

/** Every target spec carries an id and a human label; the rest is
 *  per-target data (machine numbers, byte caps, colour tables). */
export interface TargetSpec {
  /** Stable identifier, e.g. "line-sticker", "brother-nv2700-pes". */
  readonly id: string;
  /** Human-readable name for admin UIs and reports. */
  readonly label: string;
}

/** Engine parameters a target wants the generator to use. Structurally
 *  a subset of commongenerator's per-call `SubmitOpts`; kept as its own
 *  type so this package does not depend on commongenerator. */
export interface EngineHints {
  /** Output size in the engine's own notation, e.g. "1024*1024". */
  size?: string;
  quality?: string;
  background?: string;
  model?: string;
}

/** What `hints()` returns. */
export interface GenerationHints {
  /** Prompt text the app may append to or merge into its own prompt.
   *  Each fragment is one complete instruction. */
  promptFragments: string[];
  /** Named variables for apps that render prompt templates with
   *  placeholders (e.g. `{bg_color_hex}`). Values are derived from the
   *  spec, never retyped. */
  variables: Record<string, string>;
  /** Engine parameters derived from the spec. */
  engine: EngineHints;
}

/** Options every `validate()` accepts; targets may extend this. */
export interface ValidateOptions {
  /** Expected number of per-item artifacts in the deliverable
   *  (LINE: pack size 8 / 16 / 24). Target-specific default. */
  expectedCount?: number;
}

// ---------------------------------------------------------------------
// Validation report. This is gogolinesticker's `line-validator.ts`
// shape, kept byte-for-byte so the app's DB column and admin UI keep
// working unchanged. Every target's validate() returns this shape.
// ---------------------------------------------------------------------

export type ValidationSeverity = "fail" | "warn";

export type ValidationIssue = {
  /** Stable error code from the QA checklist's error-code table.
   *  Apps can decide which codes block submission vs only warn. */
  code: string;
  severity: ValidationSeverity;
  /** Filename inside the deliverable this issue refers to. Omitted for
   *  deliverable-level issues (size, structure, missing files). */
  file?: string;
  /** Human-readable detail to show in the admin UI. */
  detail: string;
};

export type ValidationStatus = "pass" | "warn" | "fail";

export type ValidationReport = {
  status: ValidationStatus;
  zip_size_bytes: number;
  zip_entry_count: number;
  expected_sticker_count: number;
  /** Bare names found inside the ZIP, sorted. Useful for the admin
   *  UI to render the actual archive contents. */
  entries: string[];
  /** Flat list of every issue found, in detection order. */
  issues: ValidationIssue[];
  /** Per-category pass/warn/fail summary so the admin UI can render
   *  a checklist view. */
  checks: {
    file_existence: ValidationStatus;
    file_format: ValidationStatus;
    dimensions: ValidationStatus;
    file_size: ValidationStatus;
    transparency: ValidationStatus;
    zip_structure: ValidationStatus;
  };
  /** ISO timestamp when this report was computed. */
  validated_at: string;
};

// ---------------------------------------------------------------------
// The profile.
// ---------------------------------------------------------------------

/**
 * One target = one profile. `Artifact` is what conform() produces for
 * ONE generated image (LINE: a 370×320 PNG buffer; embroidery: a stitch
 * pattern); `Deliverable` is what package() hands to the exit (LINE: a
 * ZIP buffer + its entry names).
 *
 * Every stage takes the spec explicitly so a profile can be run against
 * a variant spec (a different hoop, a test perturbation) without a
 * second module. Implementations default `spec` to their canonical one.
 */
export interface TargetProfile<
  Spec extends TargetSpec = TargetSpec,
  Artifact = Buffer,
  Deliverable = Buffer,
> {
  readonly spec: Spec;
  hints(spec?: Spec): GenerationHints;
  conform(image: Buffer, spec?: Spec): Promise<Artifact>;
  /** `null` slots are skipped but keep their position (LINE numbers
   *  files by slot so "07.png missing" still means "slot 7 failed"). */
  package(
    artifacts: ReadonlyArray<Artifact | null>,
    spec?: Spec,
  ): Promise<Deliverable>;
  validate(
    deliverable: Deliverable,
    spec?: Spec,
    opts?: ValidateOptions,
  ): Promise<ValidationReport>;
}
