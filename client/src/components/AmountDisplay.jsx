import { formatCurrency } from '../utils/currency';

// storedRate: tasa guardada en el registro (usada para montos históricos)
// rates: tasa del día desde contexto (fallback cuando no hay tasa guardada)
// bsAmount: Bs ya calculados (suma histórica); cuando se pasa, ignora storedRate y rates
const AmountDisplay = ({ amount, rates, storedRate, bsAmount, className = '' }) => {
  const n            = parseFloat(amount || 0);
  const effectiveRate = storedRate ? parseFloat(storedRate) : rates?.USD;
  const bsf          = bsAmount != null
    ? parseFloat(bsAmount || 0)
    : effectiveRate && n > 0 ? n * effectiveRate : null;

  return (
    <div className={className}>
      <span>{bsf !== null && bsf > 0 ? formatCurrency(bsf, 'BsF') : formatCurrency(n, 'USD')}</span>
      {bsf !== null && bsf > 0 && (
        <div className="amount-equiv">
          {formatCurrency(n, 'USD')}
        </div>
      )}
    </div>
  );
};

export default AmountDisplay;
