import type { ValidationIssue } from '../schema';

/** Collects issues; rule modules push into it and never throw. */
export class Issues {
  readonly list: ValidationIssue[] = [];
  error(path: string, message: string): void {
    this.list.push({ severity: 'error', path, message });
  }
  warn(path: string, message: string): void {
    this.list.push({ severity: 'warning', path, message });
  }
}

export const hasKey = <V>(record: Record<string, V>, key: string): boolean => Object.hasOwn(record, key);
export const blank = (s: string): boolean => s.trim() === '';
