import styles from './BookingWizard.module.css';

const STEPS = [
  { number: 1, label: '1. Periodo de Arrendamiento' },
  { number: 2, label: '2. Datos del Cliente' },
  { number: 3, label: '3. Monto y Pago' },
  { number: 4, label: '4. Comprobante y Condiciones' },
];

export function WizardStepper({ currentStep, onStepClick }) {
  return (
    <nav className={styles.stepper} aria-label="Pasos de la reserva">
      {STEPS.map((step) => {
        const isActive = step.number === currentStep;
        const isCompleted = step.number < currentStep;
        const canClick = isCompleted && currentStep < 4;

        const cls = [
          styles.stepItem,
          isActive ? styles.stepActive : '',
          isCompleted ? styles.stepCompleted : '',
          canClick ? styles.stepClickable : '',
        ]
          .filter(Boolean)
          .join(' ');

        return (
          <button
            key={step.number}
            type="button"
            className={cls}
            disabled={!canClick && !isActive}
            aria-current={isActive ? 'step' : undefined}
            onClick={() => {
              if (canClick) onStepClick(step.number);
            }}
          >
            <span className={styles.stepNumber}>{isCompleted ? '✓' : step.number}</span>
            <span className={styles.stepLabel}>{step.label}</span>
          </button>
        );
      })}
    </nav>
  );
}
