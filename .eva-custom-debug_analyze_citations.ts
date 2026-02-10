try {
  const result = typeof __state !== 'undefined' ? __state.memory.filter(memory => memory.memoryType === 'semantic') : [];
  console.log(JSON.stringify(result));
} catch (error) {
  console.error('Error detected:', error);
}