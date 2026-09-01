import * as FileSystem from 'expo-file-system';

const LOG_DIR = `${FileSystem.documentDirectory}logs/`;
const ERROR_LOG_FILE = `${LOG_DIR}errors.log`;

let initialized = false;

const ensureInitialized = async () => {
  if (initialized) return;
  try {
    const dirInfo = await FileSystem.getInfoAsync(LOG_DIR);
    if (!dirInfo.exists) {
      await FileSystem.makeDirectoryAsync(LOG_DIR, { intermediates: true });
    }
    initialized = true;
  } catch (e) {
    console.warn('Error logger init failed:', e);
  }
};

const appendToLog = async (logLine: string) => {
  await ensureInitialized();
  try {
    const fileInfo = await FileSystem.getInfoAsync(ERROR_LOG_FILE);
    if (fileInfo.exists) {
      const existingContent = await FileSystem.readAsStringAsync(ERROR_LOG_FILE);
      await FileSystem.writeAsStringAsync(ERROR_LOG_FILE, existingContent + logLine);
    } else {
      await FileSystem.writeAsStringAsync(ERROR_LOG_FILE, logLine);
    }
  } catch (e) {
    console.error('Failed to write log:', e);
  }
};

export const logError = async (context: string, error: any, extra?: any) => {
  const timestamp = new Date().toISOString();
  const errorEntry = {
    timestamp,
    context,
    message: error?.message || String(error),
    status: error?.response?.status,
    statusText: error?.response?.statusText,
    url: error?.config?.url,
    baseURL: error?.config?.baseURL,
    data: error?.response?.data,
    stack: error?.stack,
    extra,
  };

  const logLine = JSON.stringify(errorEntry) + '\n';
  await appendToLog(logLine);
  console.error(`[ERROR][${context}]`, errorEntry);
};

export const logInfo = async (context: string, data: any) => {
  const timestamp = new Date().toISOString();
  const logEntry = { timestamp, context, ...data };
  const logLine = JSON.stringify(logEntry) + '\n';
  await appendToLog(logLine);
  console.log(`[INFO][${context}]`, data);
};

export const getErrorLogs = async (): Promise<string> => {
  try {
    const content = await FileSystem.readAsStringAsync(ERROR_LOG_FILE);
    return content;
  } catch {
    return '';
  }
};

export const clearErrorLogs = async () => {
  try {
    await FileSystem.deleteAsync(ERROR_LOG_FILE, { idempotent: true });
  } catch (e) {
    console.warn('Failed to clear logs:', e);
  }
};