// This studio's site: pages, public rooms (Table + Lobby Durable Objects), D1, and R2 once storage is added.
// The code is @homie-rocks/studio's, pinned in package.json, so an update never changes a published game by surprise.
import { hostRules, useTools, useRoutes, useFunctions } from '@homie-rocks/studio/worker';
import rules from './rules/index.mjs';
import { passportRoute } from './passport/api.mjs';

hostRules(rules);
useTools(async () => (await import('./tools/index.mjs')).default);
useRoutes(passportRoute);
useFunctions(async () => (await import('./functions/index.mjs')).default);
export { default, Table, Lobby, Gate, Concentrator } from '@homie-rocks/studio/worker';