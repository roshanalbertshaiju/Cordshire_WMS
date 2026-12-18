import { createContext, useState } from 'react';
import { createPortal } from 'react-dom';

const ModalContext = createContext(null);

export const ModalProvider = ({ children }) => {
  const [isOpen, setIsOpen] = useState(false);
  const [modalConfig, setModalConfig] = useState({
    type: 'alert', // 'alert' | 'confirm' | 'prompt'
    title: '',
    message: '',
    placeholder: '',
    inputType: 'text',
    resolve: null
  });
  const [promptValue, setPromptValue] = useState('');

  const showAlert = (message, title = 'Notification') => {
    return new Promise((resolve) => {
      setModalConfig({
        type: 'alert',
        title,
        message,
        resolve
      });
      setIsOpen(true);
    });
  };

  const showConfirm = (message, title = 'Confirmation Required') => {
    return new Promise((resolve) => {
      setModalConfig({
        type: 'confirm',
        title,
        message,
        resolve
      });
      setIsOpen(true);
    });
  };

  // Replaces window.prompt(). Resolves with the entered string, or null if cancelled
  // (same contract as window.prompt) so existing call sites need minimal changes.
  const showPrompt = (message, { title = 'Enter Value', placeholder = '', defaultValue = '', inputType = 'text' } = {}) => {
    return new Promise((resolve) => {
      setPromptValue(defaultValue != null ? String(defaultValue) : '');
      setModalConfig({
        type: 'prompt',
        title,
        message,
        placeholder,
        inputType,
        resolve
      });
      setIsOpen(true);
    });
  };

  const handleConfirm = () => {
    setIsOpen(false);
    if (modalConfig.resolve) {
      modalConfig.resolve(modalConfig.type === 'prompt' ? promptValue : true);
    }
  };

  const handleCancel = () => {
    setIsOpen(false);
    if (modalConfig.resolve) {
      modalConfig.resolve(modalConfig.type === 'prompt' ? null : false);
    }
  };

  return (
    <ModalContext.Provider value={{ showAlert, showConfirm, showPrompt }}>
      {children}
      {isOpen && typeof document !== 'undefined' && createPortal(
        <div style={styles.modalOverlay}>
          <div className="glass-panel" style={styles.modalCard} onClick={(e) => e.stopPropagation()}>
            <h3 style={styles.modalTitle}>{modalConfig.title}</h3>
            <p style={styles.modalMessage}>{modalConfig.message}</p>
            {modalConfig.type === 'prompt' && (
              <input
                type={modalConfig.inputType}
                autoFocus
                value={promptValue}
                placeholder={modalConfig.placeholder}
                onChange={(e) => setPromptValue(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') handleConfirm(); }}
                style={styles.promptInput}
              />
            )}
            <div style={styles.modalActions}>
              {modalConfig.type !== 'alert' && (
                <button
                  type="button"
                  onClick={handleCancel}
                  style={styles.cancelBtn}
                >
                  Cancel
                </button>
              )}
              <button
                type="button"
                onClick={handleConfirm}
                style={styles.confirmBtn}
              >
                {modalConfig.type === 'alert' ? 'OK' : 'Confirm'}
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </ModalContext.Provider>
  );
};

export { ModalContext };
export { useModal } from './useModal';

const styles = {
  modalOverlay: {
    position: 'fixed',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    background: 'rgba(9, 12, 21, 0.75)',
    backdropFilter: 'blur(10px)',
    WebkitBackdropFilter: 'blur(10px)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 20000000,
    animation: 'fadeIn 0.2s ease-out'
  },
  modalCard: {
    maxWidth: '460px',
    width: '90%',
    padding: '28px',
    borderRadius: '16px',
    border: '1px solid rgba(249, 115, 22, 0.35)',
    boxShadow: '0 25px 60px rgba(0, 0, 0, 0.85), 0 0 30px rgba(249, 115, 22, 0.15)',
    background: 'var(--bg-surface, #101421)',
    display: 'flex',
    flexDirection: 'column',
    gap: '20px',
    animation: 'scaleIn 0.2s cubic-bezier(0.34, 1.56, 0.64, 1)'
  },
  modalTitle: {
    fontSize: '16px',
    fontWeight: '800',
    color: 'var(--text-primary)',
    textTransform: 'uppercase',
    letterSpacing: '0.05em',
    borderLeft: '3px solid var(--accent-orange)',
    paddingLeft: '10px'
  },
  modalMessage: {
    fontSize: '14px',
    color: 'var(--text-secondary)',
    lineHeight: '1.6',
    whiteSpace: 'pre-wrap'
  },
  promptInput: {
    background: 'rgba(255, 255, 255, 0.04)',
    border: '1px solid var(--border-light)',
    borderRadius: '8px',
    padding: '10px 12px',
    fontSize: '14px',
    color: 'var(--text-primary)',
    outline: 'none'
  },
  modalActions: {
    display: 'flex',
    gap: '12px',
    justifyContent: 'flex-end',
    marginTop: '8px'
  },
  confirmBtn: {
    background: 'linear-gradient(135deg, var(--accent-orange), #ea580c)',
    border: 'none',
    color: '#ffffff',
    fontSize: '13px',
    fontWeight: '700',
    padding: '10px 24px',
    borderRadius: '8px',
    cursor: 'pointer',
    boxShadow: '0 4px 12px rgba(249, 115, 22, 0.2)',
    transition: 'all 0.2s ease'
  },
  cancelBtn: {
    background: 'rgba(255, 255, 255, 0.02)',
    border: '1px solid var(--border-light)',
    color: 'var(--text-secondary)',
    fontSize: '13px',
    fontWeight: '600',
    padding: '10px 20px',
    borderRadius: '8px',
    cursor: 'pointer',
    transition: 'all 0.2s ease'
  }
};
