const DEFAULT_MODEL = "anthropic/claude-sonnet-5";

/** Deployment setting only. Never accept an RFP or browser-provided model ID. */
export function pursuitModel(stage?: import("./run").EngineName): string {
  const override = stage && process.env["PURSUIT_MODEL_" + stage.toUpperCase()]?.trim();
  const model = override || process.env.PURSUIT_MODEL?.trim();
  if (!model) return DEFAULT_MODEL;
  if (!/^[a-z0-9][a-z0-9._-]*\/[a-z0-9][a-z0-9._:-]*$/i.test(model)) {
    throw new Error("PURSUIT_MODEL must be a Gateway provider/model ID.");
  }
  return model;
}
