import type { Role } from '../core/roles';

export const bolehLihatKri = (role: Role): boolean => role === 'owner' || role === 'operasional';
