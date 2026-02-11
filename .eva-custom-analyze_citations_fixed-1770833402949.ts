const memoryType = __params.memoryType;
const keyword = __params.keyword;
const relevantMemories = __state.memory.filter(memory => memory.memoryType === memoryType && memory.content.includes(keyword));
const contributors = relevantMemories.map(memory => {
  return {
    name: memory.author || 'Unknown',
    affiliation: memory.affiliation || 'Unknown',
  };
});
console.log(JSON.stringify(contributors));