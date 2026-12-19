import {
validateExternalizedApplication,
type ExternalizedApplication,
} from './checkpoint-preparation.ts';

export const PERSISTENCE_PREPARE_CHECKPOINT_JOB = 'core.persistence.prepareCheckpoint';

export function prepareCheckpointWorkerRequest(value: unknown): ExternalizedApplication {
  validateExternalizedApplication(value);
  if (value.persistenceStorageVersion !== 3) throw new Error('Checkpoint worker requires the current storage version');
  return value;
}
