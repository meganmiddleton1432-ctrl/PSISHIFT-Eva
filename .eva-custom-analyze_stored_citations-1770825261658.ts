const __params = {};
const result = __state ? __state.memory.filter(memory => memory.memoryType === 'semantic' && memory.content.includes('citation trail')) : []; console.log(JSON.stringify(result));