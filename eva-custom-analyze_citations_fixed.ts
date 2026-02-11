const memoryType = __params.memoryType;
const keyword = __params.keyword;
const relevantMemories = await getMemory({ memoryType, keyword });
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
