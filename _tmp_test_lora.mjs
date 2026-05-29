const nlc = await import("node-llama-cpp");
const llama = await nlc.getLlama();
console.log("loading 7B base...");
const model = await llama.loadModel({ modelPath: "models/Qwen2.5-7B-Instruct-Q4_K_M.gguf" });
console.log("base loaded. creating context WITH eva-dpo-lora.gguf...");
try {
  const ctx = await model.createContext({ contextSize: 512, lora: { adapters: [{ filePath: "models/eva-dpo-lora.gguf", scale: 1.5 }] } });
  console.log("RESULT: LoRA_OK_ON_7B");
} catch (e) {
  console.log("RESULT: LoRA_FAILED_ON_7B:", e?.message ?? e);
}
process.exit(0);
