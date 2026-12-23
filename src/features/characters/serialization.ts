import { CHARACTER_SCHEMA_VERSION, type CharacterBuild, type CharacterRuntimeState } from './domain';

export type CharacterBackup = {
  format: 'kodex-character';
  schemaVersion: typeof CHARACTER_SCHEMA_VERSION;
  progressionVersion?: 1;
  exportedAt: string;
  build: CharacterBuild;
  runtime: CharacterRuntimeState;
  includedPrivateData: false;
};
export type CharacterBackupEnvelope = Omit<CharacterBackup, 'build' | 'runtime'> & { build: unknown; runtime: unknown };

export function createCharacterBackup(build: CharacterBuild, runtime: CharacterRuntimeState, exportedAt: string): CharacterBackup {
  if (build.schemaVersion !== CHARACTER_SCHEMA_VERSION || build.progressionVersion !== undefined && build.progressionVersion !== 1 ||
    runtime.progressionVersion !== undefined && runtime.progressionVersion !== 1 || !Number.isFinite(Date.parse(exportedAt)))
    throw new Error('Unsupported character version or export date');
  return { format: 'kodex-character', schemaVersion: CHARACTER_SCHEMA_VERSION, progressionVersion: 1, exportedAt, build, runtime, includedPrivateData: false };
}

// Parse the envelope only. A future importer must also validate every nested field and canonical reference.
export function parseCharacterBackup(json: string): CharacterBackupEnvelope {
  const value: unknown = JSON.parse(json);
  if (!value || typeof value !== 'object') throw new Error('Invalid character backup');
  const record = value as Record<string, unknown>;
  if (record.format !== 'kodex-character' || record.schemaVersion !== CHARACTER_SCHEMA_VERSION ||
    record.progressionVersion !== undefined && record.progressionVersion !== 1 || record.includedPrivateData !== false ||
    typeof record.exportedAt !== 'string' || !Number.isFinite(Date.parse(record.exportedAt))) throw new Error('Unsupported character backup');
  if (!record.build || typeof record.build !== 'object' || (record.build as Record<string, unknown>).schemaVersion !== CHARACTER_SCHEMA_VERSION ||
    ((record.build as Record<string, unknown>).progressionVersion !== undefined && (record.build as Record<string, unknown>).progressionVersion !== 1) ||
    !record.runtime || typeof record.runtime !== 'object' ||
    ((record.runtime as Record<string, unknown>).progressionVersion !== undefined && (record.runtime as Record<string, unknown>).progressionVersion !== 1)) throw new Error('Incomplete character backup');
  return record as CharacterBackupEnvelope;
}
