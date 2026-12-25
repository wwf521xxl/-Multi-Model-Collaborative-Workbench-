import fs from 'node:fs';
import path from 'node:path';
import type { ExperimentDataset } from './types';

export function getExperimentsPath(): string {
  return path.join(process.cwd(), 'data', 'experiments.json');
}

export function loadExperiments(): ExperimentDataset | null {
  try {
    const raw = fs.readFileSync(getExperimentsPath(), 'utf8');
    return JSON.parse(raw) as ExperimentDataset;
  } catch {
    return null;
  }
}

export function saveExperiments(dataset: ExperimentDataset): void {
  const target = getExperimentsPath();
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, JSON.stringify(dataset, null, 2), 'utf8');
}
