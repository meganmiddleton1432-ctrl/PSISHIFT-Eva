// Re-exported from shared so server (overnight self-train) and client
// (Megan's tagging UI) use the exact same scoring rules.
export { evaluateResponse, type DetectorVerdict } from "@shared/eva-detector";
