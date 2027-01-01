import type { OperationCapability } from '@awsome/shared';
import type { Operation } from './operation.ts';
import { s3Operations } from './services/s3/operations.ts';

/** Every AWS call the browser can trigger. Register a new service here. */
const services = new Map([['s3', new Map(Object.entries(s3Operations))]]);

export function findOperation(service: string, name: string): Operation | undefined {
  return services.get(service)?.get(name);
}

export function describeOperations(): Record<string, Record<string, OperationCapability>> {
  return Object.fromEntries(
    [...services].map(([service, operations]) => [
      service,
      Object.fromEntries(
        [...operations].map(([name, { kind, status, paginated, note }]) => [
          name,
          { kind, status, paginated, ...(note && { note }) },
        ]),
      ),
    ]),
  );
}
