const __params = {"memoryType":"semantic","keyword":"faculty directory emails AI"};
const { memoryType, keyword } = __params;
const results = __state.memory.filter(memory => memory.memoryType === memoryType && memory.content.includes(keyword));
console.log(JSON.stringify(results));