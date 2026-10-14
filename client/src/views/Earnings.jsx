import { useState, useEffect } from 'react';
import axios from 'axios';
import toast from 'react-hot-toast';
import AmountDisplay from '../components/AmountDisplay';
import { useExchangeRates } from '../context/ExchangeRatesContext';

const Earnings = () => {
  const currentYear = new Date().getFullYear();
  const [years, setYears] = useState([]);
  const [selectedYear, setSelectedYear] = useState(currentYear);
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modal, setModal] = useState({ show: false, month: null, notas: '', cerrado: false });
  const [saving, setSaving] = useState(false);
  const { rates } = useExchangeRates();

  useEffect(() => {
    axios.get('/earnings/years')
      .then(res => {
        const list = res.data;
        const withCurrent = list.includes(currentYear) ? list : [currentYear, ...list];
        setYears(withCurrent);
        if (list.length > 0 && !list.includes(currentYear)) {
          setSelectedYear(list[0]);
        }
      })
      .catch(() => setYears([currentYear]));
  }, []);

  useEffect(() => {
    loadEarnings(selectedYear);
  }, [selectedYear]);

  const loadEarnings = (year) => {
    setLoading(true);
    axios.get('/earnings/monthly', { params: { year, currency: 'USD' } })
      .then(res => setRows(res.data))
      .catch(err => toast.error(err.response?.data?.error || 'Error al cargar cobros'))
      .finally(() => setLoading(false));
  };

  const openModal = (row) => {
    setModal({ show: true, month: row.month, notas: row.notas || '', cerrado: !!row.cerrado });
  };

  const closeModal = () => {
    setModal({ show: false, month: null, notas: '', cerrado: false });
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await axios.put(`/earnings/${selectedYear}/${modal.month}`, {
        notas: modal.notas,
        cerrado: modal.cerrado,
      });
      toast.success('Cierre guardado');
      closeModal();
      loadEarnings(selectedYear);
    } catch (err) {
      toast.error(err.response?.data?.error || 'Error al guardar');
    } finally {
      setSaving(false);
    }
  };

  const totals = rows.reduce(
    (acc, r) => ({
      ventas:              acc.ventas              + parseFloat(r.ventas              || 0),
      ingresos:            acc.ingresos            + parseFloat(r.ingresos            || 0),
      ingresos_bs:         acc.ingresos_bs         + parseFloat(r.ingresos_bs         || 0),
      ingresos_sin_tasa:   acc.ingresos_sin_tasa   + parseFloat(r.ingresos_sin_tasa   || 0),
      gastos:              acc.gastos              + parseFloat(r.gastos              || 0),
      gastos_bs:           acc.gastos_bs           + parseFloat(r.gastos_bs           || 0),
      gastos_sin_tasa:     acc.gastos_sin_tasa     + parseFloat(r.gastos_sin_tasa     || 0),
      ganancia:            acc.ganancia            + parseFloat(r.ganancia            || 0),
      ganancia_bs:         acc.ganancia_bs         + parseFloat(r.ganancia_bs         || 0),
      socio_1:             acc.socio_1             + parseFloat(r.socio_1             || 0),
      socio_2:             acc.socio_2             + parseFloat(r.socio_2             || 0),
      socio_1_bs:          acc.socio_1_bs          + parseFloat(r.socio_1_bs          || 0),
      socio_2_bs:          acc.socio_2_bs          + parseFloat(r.socio_2_bs          || 0),
    }),
    { ventas: 0, ingresos: 0, ingresos_bs: 0, ingresos_sin_tasa: 0, gastos: 0, gastos_bs: 0, gastos_sin_tasa: 0, ganancia: 0, ganancia_bs: 0, socio_1: 0, socio_2: 0, socio_1_bs: 0, socio_2_bs: 0 }
  );

  return (
    <>
      <div className="d-flex justify-content-between align-items-center mb-4">
        <div>
          <h5 className="mb-0">Contabilidad</h5>
          <small className="text-muted">Resumen financiero por mes</small>
        </div>
        <div className="d-flex gap-2 align-items-center">
          <label className="form-label mb-0 text-muted small">Año:</label>
          <select
            className="form-select form-select-sm dashboard-currency-select"
            value={selectedYear}
            onChange={e => setSelectedYear(Number(e.target.value))}
          >
            {years.map(y => (
              <option key={y} value={y}>{y}</option>
            ))}
          </select>
        </div>
      </div>

      <div className="card border-0 shadow-sm">
        <div className="table-responsive">
          <table className="table table-hover mb-0 earnings-table">
            <thead>
              <tr>
                <th className="px-4 py-3">Mes</th>
                <th className="px-4 py-3">Ventas</th>
                <th className="px-4 py-3">Cobrado</th>
                <th className="px-4 py-3">Gastos</th>
                <th className="px-4 py-3">Ganancia</th>
                <th className="px-4 py-3">Socio 1 (50%)</th>
                <th className="px-4 py-3">Socio 2 (50%)</th>
                <th className="px-4 py-3">Estado</th>
                <th className="px-4 py-3">Acción</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={9} className="text-center py-5 text-muted">
                    <div className="spinner-border spinner-border-sm text-primary me-2" role="status"></div>
                    Cargando...
                  </td>
                </tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={9} className="text-center py-5 text-muted">
                    No hay registros para {selectedYear}
                  </td>
                </tr>
              ) : (
                rows.map(row => {
                  const hasData = parseFloat(row.ventas || 0) > 0 || parseFloat(row.ingresos || 0) > 0 || parseFloat(row.gastos || 0) > 0;
                  return (
                    <tr key={row.month} className={!hasData ? 'earnings-empty-row' : ''}>
                      <td className="px-4 py-2 fw-semibold">{row.month_name}</td>
                      <td className="px-4 py-2 text-primary">
                        {hasData ? <AmountDisplay amount={row.ventas} rates={rates} /> : '—'}
                      </td>
                      <td className="px-4 py-2 text-success">
                        {hasData ? (
                          <div className="d-flex align-items-center gap-1">
                            <AmountDisplay amount={row.ingresos} bsAmount={row.ingresos_bs || null} rates={rates} />
                            {parseFloat(row.ingresos_sin_tasa || 0) > 0 && (
                              <span
                                className="text-warning"
                                title={`${row.ingresos_sin_tasa} USD sin tasa registrada — no incluidos en el total Bs`}
                              >
                                <i className="bi bi-exclamation-triangle-fill"></i>
                              </span>
                            )}
                          </div>
                        ) : '—'}
                      </td>
                      <td className="px-4 py-2 text-danger">
                        {hasData ? (
                          <div className="d-flex align-items-center gap-1">
                            <AmountDisplay amount={row.gastos} bsAmount={row.gastos_bs || null} rates={rates} />
                            {parseFloat(row.gastos_sin_tasa || 0) > 0 && (
                              <span
                                className="text-warning"
                                title={`${row.gastos_sin_tasa} USD sin tasa registrada — no incluidos en el total Bs`}
                              >
                                <i className="bi bi-exclamation-triangle-fill"></i>
                              </span>
                            )}
                          </div>
                        ) : '—'}
                      </td>
                      <td className="px-4 py-2 fw-semibold">
                        {hasData ? <AmountDisplay amount={row.ganancia} bsAmount={row.ganancia_bs || null} rates={rates} /> : '—'}
                      </td>
                      <td className="px-4 py-2">
                        {hasData ? <AmountDisplay amount={row.socio_1} bsAmount={row.socio_1_bs || null} rates={rates} /> : '—'}
                      </td>
                      <td className="px-4 py-2">
                        {hasData ? <AmountDisplay amount={row.socio_2} bsAmount={row.socio_2_bs || null} rates={rates} /> : '—'}
                      </td>
                      <td className="px-4 py-2">
                        <span className={`badge ${row.cerrado ? 'bg-success' : 'bg-secondary'}`}>
                          {row.cerrado ? 'Cerrado' : 'Abierto'}
                        </span>
                      </td>
                      <td className="px-4 py-2">
                        <button
                          className="btn btn-sm btn-outline-primary"
                          onClick={() => openModal(row)}
                          title="Editar notas y estado"
                        >
                          <i className="bi bi-pencil"></i>
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
            {!loading && rows.length > 0 && (
              <tfoot className="earnings-tfoot">
                <tr>
                  <td className="px-4 py-2 fw-bold">Totales {selectedYear}</td>
                  <td className="px-4 py-2 fw-bold text-primary"><AmountDisplay amount={totals.ventas} rates={rates} /></td>
                  <td className="px-4 py-2 fw-bold text-success">
                    <div className="d-flex align-items-center gap-1">
                      <AmountDisplay amount={totals.ingresos} bsAmount={totals.ingresos_bs || null} rates={rates} />
                      {totals.ingresos_sin_tasa > 0 && (
                        <span className="text-warning" title={`${totals.ingresos_sin_tasa} USD sin tasa en el año`}>
                          <i className="bi bi-exclamation-triangle-fill"></i>
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-4 py-2 fw-bold text-danger">
                    <div className="d-flex align-items-center gap-1">
                      <AmountDisplay amount={totals.gastos} bsAmount={totals.gastos_bs || null} rates={rates} />
                      {totals.gastos_sin_tasa > 0 && (
                        <span className="text-warning" title={`${totals.gastos_sin_tasa} USD sin tasa en el año`}>
                          <i className="bi bi-exclamation-triangle-fill"></i>
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-4 py-2 fw-bold"><AmountDisplay amount={totals.ganancia} bsAmount={totals.ganancia_bs || null} rates={rates} /></td>
                  <td className="px-4 py-2 fw-bold"><AmountDisplay amount={totals.socio_1} bsAmount={totals.socio_1_bs || null} rates={rates} /></td>
                  <td className="px-4 py-2 fw-bold"><AmountDisplay amount={totals.socio_2} bsAmount={totals.socio_2_bs || null} rates={rates} /></td>
                  <td className="px-4 py-2"></td>
                  <td className="px-4 py-2"></td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>

      {modal.show && (
        <>
          <div className="modal-backdrop-earnings" onClick={closeModal}></div>
          <div className="earnings-modal">
            <div className="card border-0 shadow-lg earnings-modal-card">
              <div className="card-header dashboard-card-header d-flex justify-content-between align-items-center">
                <span>
                  <i className="bi bi-pencil me-2"></i>
                  Editar mes: <strong>{rows.find(r => r.month === modal.month)?.month_name}</strong>
                </span>
                <button type="button" className="btn-close" onClick={closeModal}></button>
              </div>
              <div className="card-body">
                <div className="mb-3">
                  <label htmlFor="earningsNotas" className="form-label">Notas</label>
                  <textarea
                    id="earningsNotas"
                    className="form-control"
                    rows={4}
                    value={modal.notas}
                    onChange={e => setModal(prev => ({ ...prev, notas: e.target.value }))}
                    placeholder="Observaciones del mes..."
                  />
                </div>
                <div className="form-check mb-4">
                  <input
                    type="checkbox"
                    className="form-check-input"
                    id="earningsCerrado"
                    checked={modal.cerrado}
                    onChange={e => setModal(prev => ({ ...prev, cerrado: e.target.checked }))}
                  />
                  <label className="form-check-label" htmlFor="earningsCerrado">
                    Marcar como cerrado
                  </label>
                </div>
                <div className="d-flex gap-2 justify-content-end">
                  <button type="button" className="btn btn-outline-secondary" onClick={closeModal}>
                    Cancelar
                  </button>
                  <button
                    type="button"
                    className="btn btn-success"
                    onClick={handleSave}
                    disabled={saving}
                  >
                    {saving ? 'Guardando...' : 'Guardar'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </>
      )}
    </>
  );
};

export default Earnings;
