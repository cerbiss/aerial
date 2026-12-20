import { api } from '@/lib/client.js';

// The two ways the admin panel talks to /api/admin.
export const get = q => api('/api/admin?' + new URLSearchParams(q));
export const post = body => api('/api/admin', { method: 'POST', body });
