import { getMemory } from 'eva/utils';

const memoryEntries = getMemory();
const result = memoryEntries.filter(memory => memory.memoryType === 'semantic' && memory.content.includes('citation trail'));
console.log(JSON.stringify(result));