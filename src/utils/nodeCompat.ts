/**
 * Node.js compatibility layer for Bun APIs
 */

import { promises as fs } from 'fs';
import { fileURLToPath } from 'url';
import path from 'path';

/**
 * Read file content (Node.js equivalent of Bun.file)
 */
export async function readFile(filePath: string): Promise<string> {
  try {
    return await fs.readFile(filePath, 'utf-8');
  } catch (error) {
    throw error;
  }
}

/**
 * Write file content (Node.js equivalent of Bun.write)
 */
export async function writeFile(filePath: string, content: string): Promise<void> {
  try {
    const dir = path.dirname(filePath);
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(filePath, content, 'utf-8');
  } catch (error) {
    throw error;
  }
}

/**
 * Check if file exists
 */
export async function fileExists(filePath: string): Promise<boolean> {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

/**
 * Get directory name from file URL
 */
export function getDirname(url: string): string {
  return path.dirname(fileURLToPath(url));
}

/**
 * Check if this is the main module
 */
export function isMainModule(url: string): boolean {
  const filePath = fileURLToPath(url);
  return process.argv[1] === filePath;
}