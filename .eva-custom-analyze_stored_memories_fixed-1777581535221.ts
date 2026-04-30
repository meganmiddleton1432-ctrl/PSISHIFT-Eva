const __params = {"memoryType":"semantic","keyword":"faculty professors emails MIT OR Stanford OR Berkeley OR CMU AI machine learning"};
const {memoryType, keyword} = __params;
let memories = [];
if (__state && __state.memory) {
  memories = __state.memory;
} else if (__state && __state.memories) {
  memories = __state.memories;
} else if (__state && __state.recentMemories) {
  memories = __state.recentMemories;
}
const results = memories.filter(m => (m.memoryType || m.type) === memoryType && (m.content || '').toLowerCase().includes(keyword.toLowerCase()));
console.log(JSON.stringify({
  count: results.length,
  contributors: results.map(m => ({
    content: m.content || m.semantic || '',
    type: m.memoryType || m.type,
    keyInfo: (m.content || '').match(/([A-Z][a-z]+ [A-Z][a-z]+).*?(email|professor|faculty)/gi) || []
  }))
}));