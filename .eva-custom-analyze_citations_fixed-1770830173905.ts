const memoryType = __params.memoryType;
const keyword = __params.keyword;

// Simulate loading memory data until proper access to __state.memory is resolved
const loadMemory = () => {
  // Replace this simulation with a proper memory fetching mechanism
  return [
    { memoryType: 'semantic', content: 'Name: Dr. Alice, Affiliation: AI Research Institute.' },
    { memoryType: 'semantic', content: 'Name: Dr. Bob, Affiliation: AI Labs.' }
  ];
};

const relevantMemories = loadMemory().filter(memory => memory.memoryType === memoryType && memory.content.includes(keyword));
if (relevantMemories.length > 0) {
  const extractedData = relevantMemories.map(memory => {
    // Example extraction logic: parsing names and affiliations
    const matches = memory.content.match(/Name: (.*?), Affiliation: (.*?)\./);
    return matches ? { name: matches[1], affiliation: matches[2] } : null;
  }).filter(entry => entry);
  console.log(JSON.stringify(extractedData));
} else {
  console.log(JSON.stringify([]));
}