const configuredApi = import.meta.env.VITE_API_URL;

export const API = (configuredApi || '/api').replace(/\/+$/, '');
export const SERVER_ORIGIN = /^https?:\/\//i.test(API) ? new URL(API).origin : '';
