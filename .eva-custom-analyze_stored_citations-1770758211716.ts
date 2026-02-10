const storedMemories = __params.storedMemories || [];
const storedCitations = storedMemories.filter(memory => memory.memoryType === 'semantic' && memory.content.includes('citation trail'));
const contributors = storedCitations.map(citation => {
  const matches = citation.content.match(/Author: (.*?), Affiliation: (.*?)(;|$)/);
  return matches ? { author: matches[1], affiliation: matches[2] } : null;
}).filter(Boolean);
console.log(JSON.stringify(contributors));