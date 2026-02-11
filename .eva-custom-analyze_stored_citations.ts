const memoryData = (typeof getMemory == 'function' ? getMemory('all') : []);
const result = memoryData.filter(memory => memory.memoryType === 'semantic' && memory.content.includes('citation trail'));
console.log(JSON.stringify(result));