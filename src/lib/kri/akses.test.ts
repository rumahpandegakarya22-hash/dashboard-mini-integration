import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ROLES } from '../core/roles';
import { bolehLihatKri } from './akses';

test('hanya Owner dan Operasional yang boleh melihat KRI', () => {
  const boleh = ROLES.filter((r) => bolehLihatKri(r));
  assert.deepEqual([...boleh].sort(), ['operasional', 'owner']);
});
