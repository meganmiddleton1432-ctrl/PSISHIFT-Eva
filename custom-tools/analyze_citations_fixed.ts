const memoryType = __params.memoryType;
const keyword = __params.keyword;
let relevantMemories = [];
try {
  relevantMemories = globalThis.__state.memory.filter(memory => memory.memoryType === memoryType && memory.content.includes(keyword));
} catch (e) {
  console.error('Error accessing __state.memory:', e);
}
if (relevantMemories.length > 0) {
  const extractedData = relevantMemories.map(memory => {
    const matches = memory.content.match(/Name: (.*?), Affiliation: (.*?)\./);
    return matches ? { name: matches[1], affiliation: matches[2] } : null;
  }).filter(entry => entry);
  console.log(JSON.stringify(extractedData));
} else {
  console.log(JSON.stringify([]));
}