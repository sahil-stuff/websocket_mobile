import React, { createContext, useContext, useState, ReactNode, useCallback } from 'react';
import CustomAlert, { AlertType } from '../components/ui/CustomAlert';

export interface ConfirmConfig {
  title: string;
  message?: string;
  type?: AlertType;
  confirmText?: string;
  cancelText?: string;
  isDestructive?: boolean;
  onConfirm: () => void | Promise<void>;
  onCancel?: () => void;
}

export interface PromptConfig {
  title: string;
  message?: string;
  placeholder?: string;
  defaultValue?: string;
  confirmText?: string;
  cancelText?: string;
  onConfirm: (text: string) => void | Promise<void>;
  onCancel?: () => void;
}

interface AlertContextData {
  showAlert: (title: string, message?: string, type?: AlertType) => void;
  showConfirm: (config: ConfirmConfig) => void;
  showPrompt: (config: PromptConfig) => void;
  hideAlert: () => void;
}

const AlertContext = createContext<AlertContextData | undefined>(undefined);

export const AlertProvider = ({ children }: { children: ReactNode }) => {
  const [alertConfig, setAlertConfig] = useState<{
    visible: boolean;
    title: string;
    message?: string;
    type: AlertType;
    confirmText: string;
    cancelText: string;
    showCancel: boolean;
    isDestructive: boolean;
    isPrompt: boolean;
    promptPlaceholder: string;
    defaultValue: string;
    loading: boolean;
    onConfirm?: (val?: string) => void;
    onCancel?: () => void;
  }>({
    visible: false,
    title: '',
    message: undefined,
    type: 'info',
    confirmText: 'OK',
    cancelText: 'Cancel',
    showCancel: false,
    isDestructive: false,
    isPrompt: false,
    promptPlaceholder: 'Enter text...',
    defaultValue: '',
    loading: false,
  });

  const hideAlert = useCallback(() => {
    setAlertConfig(prev => ({ ...prev, visible: false, loading: false }));
  }, []);

  const showAlert = useCallback((title: string, message?: string, type: AlertType = 'info') => {
    setAlertConfig({
      visible: true,
      title,
      message,
      type,
      confirmText: 'OK',
      cancelText: 'Cancel',
      showCancel: false,
      isDestructive: false,
      isPrompt: false,
      promptPlaceholder: '',
      defaultValue: '',
      loading: false,
      onConfirm: () => hideAlert(),
    });
  }, [hideAlert]);

  const showConfirm = useCallback(({
    title,
    message,
    type = 'warning',
    confirmText = 'Confirm',
    cancelText = 'Cancel',
    isDestructive = false,
    onConfirm,
    onCancel,
  }: ConfirmConfig) => {
    setAlertConfig({
      visible: true,
      title,
      message,
      type,
      confirmText,
      cancelText,
      showCancel: true,
      isDestructive,
      isPrompt: false,
      promptPlaceholder: '',
      defaultValue: '',
      loading: false,
      onConfirm: async () => {
        setAlertConfig(prev => ({ ...prev, loading: true }));
        try {
          await onConfirm();
        } finally {
          hideAlert();
        }
      },
      onCancel: () => {
        if (onCancel) onCancel();
        hideAlert();
      },
    });
  }, [hideAlert]);

  const showPrompt = useCallback(({
    title,
    message,
    placeholder = 'Enter text...',
    defaultValue = '',
    confirmText = 'Submit',
    cancelText = 'Cancel',
    onConfirm,
    onCancel,
  }: PromptConfig) => {
    setAlertConfig({
      visible: true,
      title,
      message,
      type: 'info',
      confirmText,
      cancelText,
      showCancel: true,
      isDestructive: false,
      isPrompt: true,
      promptPlaceholder: placeholder,
      defaultValue,
      loading: false,
      onConfirm: async (val?: string) => {
        setAlertConfig(prev => ({ ...prev, loading: true }));
        try {
          await onConfirm(val || '');
        } finally {
          hideAlert();
        }
      },
      onCancel: () => {
        if (onCancel) onCancel();
        hideAlert();
      },
    });
  }, [hideAlert]);

  return (
    <AlertContext.Provider value={{ showAlert, showConfirm, showPrompt, hideAlert }}>
      {children}
      <CustomAlert
        visible={alertConfig.visible}
        title={alertConfig.title}
        message={alertConfig.message}
        type={alertConfig.type}
        confirmText={alertConfig.confirmText}
        cancelText={alertConfig.cancelText}
        showCancel={alertConfig.showCancel}
        isDestructive={alertConfig.isDestructive}
        isPrompt={alertConfig.isPrompt}
        promptPlaceholder={alertConfig.promptPlaceholder}
        defaultValue={alertConfig.defaultValue}
        loading={alertConfig.loading}
        onConfirm={alertConfig.onConfirm}
        onClose={alertConfig.onCancel || hideAlert}
      />
    </AlertContext.Provider>
  );
};

export const useAlert = () => {
  const context = useContext(AlertContext);
  if (context === undefined) {
    throw new Error('useAlert must be used within an AlertProvider');
  }
  return context;
};
