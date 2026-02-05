import fs from 'fs';

const potentialFiles = [
  './server/outreach/reddit.ts',
  './server/config/reddit.json',
  './shared/.env',
  './server/.env'
];

export function scanForRedditCreds(): Record<string, string | undefined> {
  const found: Record<string, string | undefined> = {};
  potentialFiles.forEach((file) => {
    if (fs.existsSync(file)) {
      const data = fs.readFileSync(file, 'utf-8');
      // Simple pattern scanning for keywords
      ['clientId', 'clientSecret', 'username', 'password'].forEach((key) => {
        const match = data.match(new RegExp(`${key}.*['"]([^'"]+)['"]`));
        found[key] = match ? match[1] : undefined;
      });
    }
  });
  return found;
}