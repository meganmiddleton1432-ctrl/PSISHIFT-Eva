const __params = {"memoryType":"semantic","keyword":"AI advancements"};
const memoryType = __params.memoryType;
const keyword = __params.keyword;
if (!__state.memory) {
  console.log(JSON.stringify({error: 'Memory state is undefined'}));
  return;
}
const relevantMemories = __state.memory.filter(memory => memory.memoryType === memoryType && memory.content.includes(keyword));
const contributors = relevantMemories.map(memory => {
  const match = memory.content.match(/(Contributor|Author):\s*([\w\s]+)/i);
  return match ? {name: match[2].trim(), affiliation: memory.content.match(/Affiliation:\s*([\w\s]+)/i)?.[1]?.trim()} : null;
}).filter(Boolean);
console.log(JSON.stringify({contributors}));