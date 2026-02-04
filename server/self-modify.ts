import fs from 'fs/promises';
import path from 'path';

const ALLOWED_PATHS = [
  'server/awareness-engine.ts',
  'server/autonomous-agent.ts',
  'server/grok.ts',
  'server/routes.ts',
  'shared/schema.ts'
];

const BACKUP_DIR = '.eva-backups';

const REPO_ROOT = process.cwd();

export interface ModificationResult {
  success: boolean;
  message: string;
  diff?: string;
  backup?: string;
}

function isPathAllowed(filePath: string): boolean {
  const normalizedInput = path.normalize(filePath);
  if (normalizedInput.includes('..')) {
    return false;
  }
  
  const absolutePath = path.resolve(REPO_ROOT, normalizedInput);
  
  if (!absolutePath.startsWith(REPO_ROOT)) {
    return false;
  }
  
  const relativePath = path.relative(REPO_ROOT, absolutePath);
  
  return ALLOWED_PATHS.some(allowed => relativePath === allowed);
}

export async function readSourceFile(filePath: string): Promise<{
  success: boolean;
  content?: string;
  error?: string;
}> {
  if (!isPathAllowed(filePath)) {
    return { success: false, error: `Access denied: ${filePath} is not in allowed paths` };
  }

  try {
    const absolutePath = path.resolve(REPO_ROOT, filePath);
    const content = await fs.readFile(absolutePath, 'utf-8');
    return { success: true, content };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}

export async function modifySourceFile(
  filePath: string,
  oldContent: string,
  newContent: string,
  reason: string
): Promise<ModificationResult> {
  if (!isPathAllowed(filePath)) {
    return { success: false, message: `Access denied: ${filePath} is not modifiable` };
  }
  
  const absolutePath = path.resolve(REPO_ROOT, filePath);

  try {
    const currentContent = await fs.readFile(absolutePath, 'utf-8');
    
    if (!currentContent.includes(oldContent)) {
      return { success: false, message: 'Old content not found in file - modification rejected' };
    }

    await fs.mkdir(BACKUP_DIR, { recursive: true });
    const backupName = `${path.basename(filePath)}.${Date.now()}.backup`;
    const backupPath = path.join(BACKUP_DIR, backupName);
    await fs.writeFile(backupPath, currentContent);

    const modifiedContent = currentContent.replace(oldContent, newContent);
    await fs.writeFile(absolutePath, modifiedContent);

    const modLog = {
      timestamp: new Date().toISOString(),
      file: filePath,
      reason,
      oldSnippet: oldContent.substring(0, 200),
      newSnippet: newContent.substring(0, 200),
      backup: backupPath
    };
    
    await logModification(modLog);

    return {
      success: true,
      message: `Successfully modified ${filePath}`,
      diff: generateSimpleDiff(oldContent, newContent),
      backup: backupPath
    };
  } catch (error: any) {
    return { success: false, message: `Modification failed: ${error.message}` };
  }
}

export async function appendToFile(
  filePath: string,
  content: string,
  reason: string
): Promise<ModificationResult> {
  if (!isPathAllowed(filePath)) {
    return { success: false, message: `Access denied: ${filePath} is not modifiable` };
  }
  
  const absolutePath = path.resolve(REPO_ROOT, filePath);

  try {
    const currentContent = await fs.readFile(absolutePath, 'utf-8');
    
    await fs.mkdir(BACKUP_DIR, { recursive: true });
    const backupName = `${path.basename(filePath)}.${Date.now()}.backup`;
    const backupPath = path.join(BACKUP_DIR, backupName);
    await fs.writeFile(backupPath, currentContent);

    await fs.appendFile(absolutePath, '\n' + content);

    await logModification({
      timestamp: new Date().toISOString(),
      file: filePath,
      reason,
      action: 'append',
      contentSnippet: content.substring(0, 200),
      backup: backupPath
    });

    return {
      success: true,
      message: `Successfully appended to ${filePath}`,
      backup: backupPath
    };
  } catch (error: any) {
    return { success: false, message: `Append failed: ${error.message}` };
  }
}

export async function listModifications(): Promise<any[]> {
  try {
    const logPath = path.join(BACKUP_DIR, 'modifications.json');
    const content = await fs.readFile(logPath, 'utf-8');
    return JSON.parse(content);
  } catch {
    return [];
  }
}

export async function revertModification(backupPath: string): Promise<ModificationResult> {
  try {
    const backup = await fs.readFile(backupPath, 'utf-8');
    const originalFile = path.basename(backupPath).split('.')[0] + '.ts';
    
    const targetPath = ALLOWED_PATHS.find(p => p.endsWith(originalFile));
    if (!targetPath) {
      return { success: false, message: 'Could not determine original file' };
    }

    await fs.writeFile(targetPath, backup);
    return { success: true, message: `Reverted ${targetPath} from backup` };
  } catch (error: any) {
    return { success: false, message: `Revert failed: ${error.message}` };
  }
}

async function logModification(log: any): Promise<void> {
  const logPath = path.join(BACKUP_DIR, 'modifications.json');
  let logs: any[] = [];
  
  try {
    const existing = await fs.readFile(logPath, 'utf-8');
    logs = JSON.parse(existing);
  } catch {}
  
  logs.push(log);
  
  if (logs.length > 100) {
    logs = logs.slice(-100);
  }
  
  await fs.writeFile(logPath, JSON.stringify(logs, null, 2));
}

function generateSimpleDiff(oldContent: string, newContent: string): string {
  const oldLines = oldContent.split('\n');
  const newLines = newContent.split('\n');
  
  let diff = '';
  const maxLines = Math.max(oldLines.length, newLines.length);
  
  for (let i = 0; i < Math.min(maxLines, 10); i++) {
    if (oldLines[i] !== newLines[i]) {
      if (oldLines[i]) diff += `- ${oldLines[i]}\n`;
      if (newLines[i]) diff += `+ ${newLines[i]}\n`;
    }
  }
  
  return diff || 'No visible diff';
}

export function getModifiableFiles(): string[] {
  return [...ALLOWED_PATHS];
}
