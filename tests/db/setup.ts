import type { TestProject } from 'vitest/node';
import { localApi, type LocalApi } from '../helpers/accounts';

declare module 'vitest' {
  export interface ProvidedContext {
    api: LocalApi;
  }
}

export default function setup(project: TestProject) {
  project.provide('api', localApi());
}
