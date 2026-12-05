const timestamp = () => new Date().toISOString();

export const logger = {
  info: (msg, meta = '') => console.log(`[${timestamp()}] [INFO] ${msg}`, meta),
  warn: (msg, meta = '') => console.warn(`[${timestamp()}] [WARN] ${msg}`, meta),
  error: (msg, meta = '') => console.error(`[${timestamp()}] [ERROR] ${msg}`, meta)
};

