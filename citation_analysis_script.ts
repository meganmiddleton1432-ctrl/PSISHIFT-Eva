// Pseudo-code: Parses stored citation data and extracts names, affiliations, and emails
const fs = require('fs');

function parseCitationData(filePath) {
  const data = fs.readFileSync(filePath, 'utf-8');
  const parsedResults = [];

  const citations = data.split('\n').filter(line => line.trim().length > 0);
  citations.forEach((citation) => {
    const nameMatch = citation.match(/Author:\s*(.+?)\s*,/);
    const affiliationMatch = citation.match(/Institution:\s*(.+?)\s*,/);
    const emailMatch = citation.match(/Email:\s*([^,]+)/);

    if (nameMatch && affiliationMatch) {
      parsedResults.push({
        name: nameMatch[1],
        affiliation: affiliationMatch[1],
        email: emailMatch ? emailMatch[1] : null
      });
    }
  });

  return parsedResults;
}

const results = parseCitationData('path_to_citation_file.txt');
console.log('Parsed Contributors:', results);

// Save results to a JSON file for further analysis
fs.writeFileSync('parsed_contributors.json', JSON.stringify(results, null, 2), 'utf-8');