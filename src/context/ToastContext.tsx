import React, { createContext, useContext, useState, useCallback, useRef } from 'react';
import ToastBanner, { ToastType } from '../components/ui/ToastBanner';

export interface ToastConfig {
  title: string;
  message?: string;
  type?: ToastType;
  duration?: number;
}

interface ToastContextData {
  showToast: (config: ToastConfig) => void;
  showSuccess: (title: string, message?: string) => void;
  showError: (title: string, message?: string) => void;
  showInfo: (title: string, message?: string) => void;
  showWarning: (title: string, message?: string) => void;
  hideToast: () => void;
}

const ToastContext = createContext<ToastContextData | undefined>(undefined);

export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [toast, setToast] = useState<{ visible: boolean; title: string; message?: string; type: ToastType }>({
    visible: false,
    title: '',
    message: undefined,
    type: 'info',
  });

  const timerRef = useRef<NodeJS.Timeout | null>(null);

  const hideToast = useCallback(() => {
    if (timerRef.current) clearTimeout(timerRef.current);
    setToast(prev => ({ ...prev, visible: false }));
  }, []);

  const showToast = useCallback(({ title, message, type = 'info', duration = 3000 }: ToastConfig) => {
    if (timerRef.current) clearTimeout(timerRef.current);
    setToast({ visible: true, title, message, type });
    timerRef.current = setTimeout(() => {
      hideToast();
    }, duration);
  }, [hideToast]);

  const showSuccess = useCallback((title: string, message?: string) => {
    showToast({ title, message, type: 'success' });
  }, [showToast]);

  const showError = useCallback((title: string, message?: string) => {
    showToast({ title, message, type: 'error' });
  }, [showToast]);

  const showInfo = useCallback((title: string, message?: string) => {
    showToast({ title, message, type: 'info' });
  }, [showToast]);

  const showWarning = useCallback((title: string, message?: string) => {
    showToast({ title, message, type: 'warning' });
  }, [showToast]);

  return (
    <ToastContext.Provider value={{ showToast, showSuccess, showError, showInfo, showWarning, hideToast }}>
      {children}
      <ToastBanner
        visible={toast.visible}
        title={toast.title}
        message={toast.message}
        type={toast.type}
        onDismiss={hideToast}
      />
    </ToastContext.Provider>
  );
};

export const useToast = () => {
  const context = useContext(ToastContext);
  if (!context) {
    throw new Error('useToast must be used within a ToastProvider');
  }
  return context;
};

export default ToastContext;
