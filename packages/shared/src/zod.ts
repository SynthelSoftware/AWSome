import { z } from 'zod';

// Zod would otherwise try eval, which the production content security policy blocks.
z.config({ jitless: true });

export { z };
