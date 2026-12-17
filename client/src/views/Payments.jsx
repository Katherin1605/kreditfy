import { useState, useEffect, useRef, useMemo } from 'react';
import axios from 'axios';
import toast from 'react-hot-toast';
import { formatCurrency, formatDate } from '../utils/currency';
import { useExchangeRates } from '../context/ExchangeRatesContext';
import AmountDisplay from '../components/AmountDisplay';
import Pagination from '../components/Pagination';
import useConfirm from '../hooks/useConfirm';

const OVERDUE_DAYS = 30;
const LIMIT = 10;

const isOverdue = (sale) => {
  const ref = sale.last_payment_date
    ? new Date(sale.last_payment_date)
    : new Date(sale.sale_date || sale.created_at);
  const days = (Date.now() - ref.getTime()) / (1000 * 60 * 60 * 24);
  return days > OVERDUE_DAYS;
};

const METHOD_LABELS = { cash: 'Efectivo', transfer: 'Transferencia', card: 'Tarjeta' };

const formatDayHeader = (dateStr) => {
  const d = new Date(dateStr + 'T00:00:00');
  return d.toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
};

const Payments = () => {
  /* ── Vista activa ───────────────────────────── */
  const [viewMode, setViewMode] = useState('sales'); // 'sales' | 'log'

  /* ── Estado: pestaña Ventas ─────────────────── */
  const [sales, setSales] = useState([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState(
    () => localStorage.getItem('payments_statusFilter') || 'pending'
  );
  const [selectedMonth, setSelectedMonth] = useState(
    () => localStorage.getItem('payments_selectedMonth') || new Date().toISOString().slice(0, 7)
  );
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({ total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [selectedSale, setSelectedSale] = useState(null);
  const [saleDetail, setSaleDetail] = useState(null);
  const [payments, setPayments] = useState([]);
  const [showPayForm, setShowPayForm] = useState(false);
  const [editingPayment, setEditingPayment] = useState(null);
  const [payForm, setPayForm] = useState({ cuotasAPagar: 1, amount: '', method: '', payment_date: new Date().toISOString().split('T')[0], exchange_rate: '' });
  const debounceRef = useRef(null);
  const skipRateFetchRef = useRef(false);

  /* ── Estado: pestaña Pagos ──────────────────── */
  const [logFilter, setLogFilter] = useState('month'); // 'day' | 'month'
  const [selectedDay, setSelectedDay] = useState(() => new Date().toISOString().split('T')[0]);
  const [logMonth, setLogMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [paymentLog, setPaymentLog] = useState([]);
  const [loadingLog, setLoadingLog] = useState(false);
  const [logSearch, setLogSearch] = useState('');

  const { confirmModal, ask } = useConfirm();
  const { rates } = useExchangeRates();

  const [mYear, mMonth] = selectedMonth.split('-').map(Number);
  const monthFrom = `${selectedMonth}-01`;
  const monthTo   = new Date(mYear, mMonth, 0).toISOString().split('T')[0];

  /* ── Persistencia ───────────────────────────── */
  useEffect(() => { localStorage.setItem('payments_selectedMonth', selectedMonth); }, [selectedMonth]);
  useEffect(() => { localStorage.setItem('payments_statusFilter', statusFilter); }, [statusFilter]);

  /* ── Efectos: pestaña Ventas ────────────────── */
  useEffect(() => {
    loadSales(search, page, monthFrom, monthTo, statusFilter);
  }, [page]);

  useEffect(() => {
    clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      if (page !== 1) setPage(1);
      else loadSales(search, 1, monthFrom, monthTo, statusFilter);
    }, 350);
  }, [search]);

  useEffect(() => {
    if (page !== 1) setPage(1);
    else loadSales(search, 1, monthFrom, monthTo, statusFilter);
  }, [selectedMonth, statusFilter]);

  useEffect(() => {
    if (!showPayForm) return;
    if (skipRateFetchRef.current) { skipRateFetchRef.current = false; return; }
    axios.get('/exchange-rates', { params: { date: payForm.payment_date } })
      .then(res => { if (res.data.USD) setPayForm(prev => ({ ...prev, exchange_rate: String(res.data.USD) })); })
      .catch(() => {});
  }, [payForm.payment_date, showPayForm]);

  /* ── Efecto: pestaña Pagos ──────────────────── */
  useEffect(() => {
    if (viewMode !== 'log') return;
    loadPaymentLog(logFilter, selectedDay, logMonth);
  }, [viewMode, logFilter, selectedDay, logMonth]);

  /* ── Funciones: pestaña Ventas ──────────────── */
  const loadSales = (q = '', p = 1, from = '', to = '', status = 'pending', silent = false) => {
    if (!silent) setLoading(true);
    const params = { page: p, limit: LIMIT, status };
    if (q) {
      params.q = q;
    } else {
      if (from) params.date_from = from;
      if (to)   params.date_to   = to;
    }
    axios.get('/sales', { params })
      .then(res => {
        const data = res.data;
        if (Array.isArray(data)) {
          setSales(data);
          setPagination({ total: data.length, totalPages: 1 });
        } else {
          setSales(data.data || []);
          setPagination({ total: data.total || 0, totalPages: data.totalPages || 1 });
        }
      })
      .catch(err => toast.error(err.response?.data?.error || 'Error al cargar las ventas'))
      .finally(() => { if (!silent) setLoading(false); });
  };

  const handleSelectSale = (sale) => {
    setSelectedSale(sale);
    setShowPayForm(false);
    setPayForm({ cuotasAPagar: 1, amount: '', method: '', payment_date: new Date().toISOString().split('T')[0], exchange_rate: '' });
    Promise.all([
      axios.get(`/sales/${sale.id}`),
      axios.get(`/payments/sale/${sale.id}`)
    ])
      .then(([detailRes, paymentsRes]) => {
        setSaleDetail(detailRes.data);
        setPayments(paymentsRes.data);
      })
      .catch(err => toast.error(err.response?.data?.error || 'Error al cargar el detalle'));
  };

  const handleCloseDetail = () => {
    setSelectedSale(null);
    setSaleDetail(null);
    setPayments([]);
    setShowPayForm(false);
  };

  const refreshAfterPaymentChange = () =>
    Promise.all([
      axios.get(`/sales/${selectedSale.id}`),
      axios.get(`/payments/sale/${selectedSale.id}`),
    ]).then(([detailRes, paymentsRes]) => {
      const updatedSale = detailRes.data;
      const statusChanged = updatedSale.status !== selectedSale.status;

      setSaleDetail(updatedSale);
      setPayments(paymentsRes.data);
      setSelectedSale(prev => ({ ...prev, ...updatedSale }));
      setShowPayForm(false);
      setEditingPayment(null);
      setPayForm({ cuotasAPagar: 1, amount: '', method: '', payment_date: new Date().toISOString().split('T')[0], exchange_rate: '' });

      if (statusChanged) {
        loadSales(search, page, monthFrom, monthTo, statusFilter);
      } else {
        setSales(prev => prev.map(s => s.id === updatedSale.id ? { ...s, ...updatedSale } : s));
      }
    });

  const handleSubmitPago = (e) => {
    e.preventDefault();
    const amount = parseFloat(payForm.amount.replace(/,/g, ''));
    if (amount <= 0) { toast.error('El monto debe ser mayor a 0'); return; }
    if (!editingPayment) {
      const balance = parseFloat(selectedSale.balance);
      if (amount > balance) { toast.error('El monto no puede superar el saldo pendiente'); return; }
    }
    const body = {
      sale_id: selectedSale.id,
      amount,
      payment_date: payForm.payment_date || new Date().toISOString().split('T')[0],
      exchange_rate: parseFloat(payForm.exchange_rate) || null,
      ...(payForm.method ? { method: payForm.method } : {})
    };
    const request = editingPayment
      ? axios.put(`/payments/${editingPayment.id}`, body)
      : axios.post('/payments', body);
    request
      .then(() => refreshAfterPaymentChange())
      .then(() => toast.success(editingPayment ? 'Pago actualizado' : 'Pago registrado'))
      .catch(err => toast.error(err.response?.data?.error || (editingPayment ? 'Error al actualizar el pago' : 'Error al registrar el pago')));
  };

  const handleEditPago = (pago) => {
    skipRateFetchRef.current = true;
    setEditingPayment(pago);
    setPayForm({
      cuotasAPagar: 1,
      amount: parseFloat(pago.amount).toFixed(2),
      method: pago.method || '',
      payment_date: pago.payment_date ? pago.payment_date.split('T')[0] : new Date().toISOString().split('T')[0],
      exchange_rate: pago.exchange_rate ? String(pago.exchange_rate) : '',
    });
    setShowPayForm(true);
  };

  const handleDeletePago = async (pago) => {
    const ok = await ask('¿Eliminar este pago? El saldo de la venta será restaurado.');
    if (!ok) return;
    axios.delete(`/payments/${pago.id}`)
      .then(() => refreshAfterPaymentChange())
      .then(() => toast.success('Pago eliminado'))
      .catch(err => toast.error(err.response?.data?.error || 'Error al eliminar el pago'));
  };

  /* ── Funciones: pestaña Pagos ───────────────── */
  const loadPaymentLog = (filter = logFilter, day = selectedDay, month = logMonth) => {
    setLoadingLog(true);
    let date_from, date_to;
    if (filter === 'day') {
      date_from = day;
      date_to   = day;
    } else {
      const [y, m] = month.split('-').map(Number);
      date_from = `${month}-01`;
      date_to   = new Date(y, m, 0).toISOString().split('T')[0];
    }
    axios.get('/payments/log', { params: { date_from, date_to } })
      .then(res => setPaymentLog(res.data))
      .catch(err => toast.error(err.response?.data?.error || 'Error al cargar los pagos'))
      .finally(() => setLoadingLog(false));
  };

  const handleDeleteFromLog = async (pago) => {
    const ok = await ask('¿Eliminar este pago? El saldo de la venta será restaurado.');
    if (!ok) return;
    axios.delete(`/payments/${pago.id}`)
      .then(() => {
        setPaymentLog(prev => prev.filter(p => p.id !== pago.id));
        toast.success('Pago eliminado');
      })
      .catch(err => toast.error(err.response?.data?.error || 'Error al eliminar el pago'));
  };

  const handleViewSaleFromLog = (pago) => {
    setViewMode('sales');
    Promise.all([
      axios.get(`/sales/${pago.sale_id}`),
      axios.get(`/payments/sale/${pago.sale_id}`)
    ]).then(([saleRes, paymentsRes]) => {
      setSaleDetail(saleRes.data);
      setSelectedSale(saleRes.data);
      setPayments(paymentsRes.data);
      setShowPayForm(false);
      setEditingPayment(null);
    }).catch(() => toast.error('Error al cargar la venta'));
  };

  const handlePrintLog = () => {
    document.body.classList.add('printing-payment-log');
    const prev = document.title;
    document.title = `kreditfy-pagos-${logFilter === 'day' ? selectedDay : logMonth}`;
    window.print();
    document.title = prev;
    document.body.classList.remove('printing-payment-log');
  };

  const logMonthLabel = new Date(logMonth + '-01T00:00:00')
    .toLocaleDateString('es-ES', { month: 'long', year: 'numeric' });

  /* ── Helpers ────────────────────────────────── */
  const getCuotasPagadas = (sale) => {
    const valorCuota = parseFloat(sale.valor_cuota);
    if (!valorCuota) return 0;
    return Math.floor(parseFloat(sale.total_paid) / valorCuota);
  };

  const getProgressColor = (pct) => {
    if (pct >= 70) return 'bg-success';
    if (pct >= 30) return 'bg-warning';
    return 'bg-danger';
  };

  const hasFilters = !!search;

  const totalPagadoBs = useMemo(
    () => payments.reduce((sum, p) =>
      p.exchange_rate ? sum + parseFloat(p.amount) * parseFloat(p.exchange_rate) : sum, 0),
    [payments]
  );
  const hayPagosSinTasa = useMemo(
    () => payments.some(p => !p.exchange_rate),
    [payments]
  );

  /* ── Datos agrupados del log ────────────────── */
  const paymentLogFiltered = useMemo(() => {
    if (!logSearch.trim()) return paymentLog;
    const q = logSearch.trim().toLowerCase();
    return paymentLog.filter(p => p.customer_name?.toLowerCase().includes(q));
  }, [paymentLog, logSearch]);

  const paymentLogGrouped = useMemo(() => {
    const groups = {};
    paymentLogFiltered.forEach(p => {
      const day = (p.payment_date || '').split('T')[0];
      if (!groups[day]) groups[day] = [];
      groups[day].push(p);
    });
    return Object.entries(groups).sort(([a], [b]) => a.localeCompare(b));
  }, [paymentLogFiltered]);

  const logTotal = useMemo(
    () => paymentLogFiltered.reduce((sum, p) => sum + parseFloat(p.amount), 0),
    [paymentLogFiltered]
  );

  /* ── Render ─────────────────────────────────── */
  return (
    <>
      {confirmModal}
      <h5 className="mb-3">Control de Pagos</h5>

      {/* Tabs principales */}
      <div className="d-flex gap-2 mb-4">
        <button
          type="button"
          className={`btn btn-sm ${viewMode === 'sales' ? 'btn-primary' : 'btn-outline-primary'}`}
          onClick={() => setViewMode('sales')}
        >
          <i className="bi bi-cart-check me-1"></i>Ventas Pendientes
        </button>
        <button
          type="button"
          className={`btn btn-sm ${viewMode === 'log' ? 'btn-primary' : 'btn-outline-primary'}`}
          onClick={() => setViewMode('log')}
        >
          <i className="bi bi-journal-text me-1"></i>Pagos
        </button>
      </div>

      {/* ══════════════ PESTAÑA VENTAS ══════════════ */}
      {viewMode === 'sales' && (
        <div className="row g-4">
          <div className="col-lg-5">
            <div className="card">
              <div className="card-header dashboard-card-header d-flex justify-content-between align-items-center">
                <strong>{statusFilter === 'pending' ? 'Ventas Pendientes' : 'Ventas Pagadas'}</strong>
                <span className="badge bg-secondary">{pagination.total}</span>
              </div>

              <div className="card-body border-bottom pb-3 pt-3 px-3">
                <div className="btn-group w-100 mb-3" role="group">
                  <button
                    type="button"
                    className={`btn btn-sm ${statusFilter === 'pending' ? 'btn-primary' : 'btn-outline-primary'}`}
                    onClick={() => { setStatusFilter('pending'); setSelectedSale(null); setSaleDetail(null); setPayments([]); }}
                  >
                    <i className="bi bi-hourglass-split me-1"></i>Pendientes
                  </button>
                  <button
                    type="button"
                    className={`btn btn-sm ${statusFilter === 'paid' ? 'btn-success' : 'btn-outline-success'}`}
                    onClick={() => { setStatusFilter('paid'); setSelectedSale(null); setSaleDetail(null); setPayments([]); }}
                  >
                    <i className="bi bi-check-circle me-1"></i>Pagadas
                  </button>
                </div>
                <div className="input-group input-group-sm mb-2">
                  <span className="input-group-text bg-white border-end-0">
                    <i className="bi bi-search text-muted"></i>
                  </span>
                  <input
                    type="text"
                    className="form-control form-control-sm border-start-0"
                    placeholder="Buscar por cliente..."
                    value={search}
                    onChange={e => setSearch(e.target.value)}
                  />
                </div>
                <div className="d-flex align-items-center gap-2 mt-1">
                  <button
                    className="btn btn-sm btn-outline-secondary"
                    disabled={!!search}
                    onClick={() => {
                      const [y, m] = selectedMonth.split('-').map(Number);
                      const prev = new Date(y, m - 2, 1);
                      setSelectedMonth(`${prev.getFullYear()}-${String(prev.getMonth() + 1).padStart(2, '0')}`);
                    }}
                  >
                    <i className="bi bi-chevron-left"></i>
                  </button>
                  <input
                    type="month"
                    className={`form-control form-control-sm period-month-input${search ? ' opacity-50' : ''}`}
                    value={selectedMonth}
                    max={new Date().toISOString().slice(0, 7)}
                    disabled={!!search}
                    onChange={e => setSelectedMonth(e.target.value)}
                  />
                  <button
                    className="btn btn-sm btn-outline-secondary"
                    disabled={!!search || selectedMonth >= new Date().toISOString().slice(0, 7)}
                    onClick={() => {
                      const [y, m] = selectedMonth.split('-').map(Number);
                      const next = new Date(y, m, 1);
                      setSelectedMonth(`${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}`);
                    }}
                  >
                    <i className="bi bi-chevron-right"></i>
                  </button>
                </div>
                {search && (
                  <small className="text-info d-block mt-1">
                    <i className="bi bi-info-circle me-1"></i>
                    Buscando en todos los meses
                  </small>
                )}
              </div>

              <div className="card-body p-3">
                {loading ? (
                  <div className="d-flex flex-column gap-2">
                    {Array.from({ length: 4 }).map((_, i) => (
                      <div key={i} className="skeleton-card skeleton-sale-card"></div>
                    ))}
                  </div>
                ) : sales.length === 0 ? (
                  <p className="text-muted text-center py-4">
                    {hasFilters ? 'Sin resultados para ese filtro' : statusFilter === 'paid' ? 'No hay ventas pagadas' : 'No hay ventas pendientes'}
                  </p>
                ) : (
                  sales.map(s => {
                    const overdue = isOverdue(s);
                    const cuotasPagadas = getCuotasPagadas(s);
                    const pct = s.cuotas > 0 ? Math.round((cuotasPagadas / s.cuotas) * 100) : 0;
                    return (
                      <div
                        key={s.id}
                        className={`card mb-3 payment-sale-card ${selectedSale?.id === s.id ? 'payment-sale-card--active' : ''}`}
                        onClick={() => handleSelectSale(s)}
                      >
                        <div className="card-body py-2">
                          <div className="d-flex justify-content-between align-items-start">
                            <div className="d-flex align-items-center gap-2">
                              <h6 className="mb-0">{s.customer_name}</h6>
                              {overdue && <span className="badge bg-danger">Vencida</span>}
                            </div>
                            <i className="bi bi-eye text-primary fs-5"></i>
                          </div>
                          <small className="text-muted">{formatDate(s.sale_date || s.created_at)}</small>
                          <div className="d-flex justify-content-between mt-2 mb-1 small">
                            <span>Total: <strong><AmountDisplay amount={s.total} rates={rates} storedRate={s.exchange_rate} /></strong></span>
                            <span className="text-muted">{cuotasPagadas}/{s.cuotas} cuotas</span>
                            <span className="text-warning fw-bold">Saldo: <AmountDisplay amount={s.balance} rates={rates} storedRate={s.exchange_rate} /></span>
                          </div>
                          <div className="progress progress-xs">
                            <div className={`progress-bar progress-bar-dynamic ${getProgressColor(pct)}`} style={{ '--bar-width': `${pct}%` }} />
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              <Pagination
                page={page}
                totalPages={pagination.totalPages}
                total={pagination.total}
                onPageChange={setPage}
              />
            </div>
          </div>

          <div className="col-lg-7">
            {selectedSale ? (
              <div className="card">
                <div className="card-header dashboard-card-header d-flex justify-content-between align-items-center">
                  <div className="d-flex align-items-center gap-2">
                    <strong>Detalle de Venta</strong>
                    {parseFloat(selectedSale.balance) <= 0
                      ? <span className="badge bg-success">Pagada</span>
                      : isOverdue(selectedSale) && <span className="badge bg-danger">Vencida</span>
                    }
                  </div>
                  <button type="button" className="btn-close" onClick={handleCloseDetail} />
                </div>
                <div className="card-body">

                  <div className="row mb-2">
                    <div className="col-6">
                      <p className="text-muted mb-0 small">Cliente</p>
                      <p className="fw-bold mb-0">{selectedSale.customer_name}</p>
                    </div>
                    <div className="col-4">
                      <p className="text-muted mb-0 small">Fecha</p>
                      <p className="mb-0">{formatDate(selectedSale.sale_date || selectedSale.created_at)}</p>
                    </div>
                    <div className="col-2">
                      <p className="text-muted mb-0 small">Moneda</p>
                      <span className="badge bg-light text-dark border">Bs</span>
                    </div>
                  </div>

                  <hr />
                  <p className="text-muted small mb-2">Productos vendidos</p>
                  {saleDetail?.details?.map(d => (
                    <div key={d.id} className="d-flex justify-content-between align-items-center small mb-1">
                      <span>
                        {d.product_name}
                        {d.product_sku && <span className="badge bg-light text-secondary border ms-1">{d.product_sku}</span>}
                        {' '}× {d.quantity}
                      </span>
                      <AmountDisplay amount={d.quantity * parseFloat(d.price)} rates={rates} storedRate={selectedSale.exchange_rate} />
                    </div>
                  ))}

                  <hr />
                  <div className="d-flex justify-content-between mb-1">
                    <span>Total</span>
                    <strong><AmountDisplay amount={selectedSale.total} rates={rates} storedRate={selectedSale.exchange_rate} /></strong>
                  </div>
                  <div className="d-flex justify-content-between mb-1">
                    <span className="text-muted small">Cuotas</span>
                    <span className="small">
                      {getCuotasPagadas(selectedSale)}/{selectedSale.cuotas} pagadas
                      &nbsp;·&nbsp;
                      {formatCurrency(selectedSale.valor_cuota || 0, 'USD')}/c.
                    </span>
                  </div>

                  {selectedSale.cuotas > 1 && (() => {
                    const cuotasPagadas = getCuotasPagadas(selectedSale);
                    const pct = Math.round((cuotasPagadas / selectedSale.cuotas) * 100);
                    return (
                      <div className="mb-2">
                        <div className="d-flex justify-content-between small text-muted mb-1">
                          <span>Progreso de cuotas</span>
                          <span>{pct}%</span>
                        </div>
                        <div className="progress progress-sm">
                          <div className={`progress-bar progress-bar-dynamic ${getProgressColor(pct)}`} style={{ '--bar-width': `${pct}%` }} />
                        </div>
                      </div>
                    );
                  })()}

                  <div className="d-flex justify-content-between mb-1">
                    <span className="text-muted small">Cuotas restantes</span>
                    <span className="small">{selectedSale.cuotas - getCuotasPagadas(selectedSale)}</span>
                  </div>
                  <div className="d-flex justify-content-between mb-1 text-success">
                    <span>Pagado</span>
                    <div className="text-end">
                      <AmountDisplay
                        amount={selectedSale.total_paid}
                        bsAmount={totalPagadoBs > 0 ? totalPagadoBs : null}
                        rates={rates}
                      />
                      {hayPagosSinTasa && (
                        <small className="text-warning d-block">
                          <i className="bi bi-exclamation-triangle-fill me-1"></i>
                          Algunos pagos sin tasa registrada
                        </small>
                      )}
                    </div>
                  </div>
                  <div className="d-flex justify-content-between fw-bold text-warning">
                    <span>Saldo pendiente</span>
                    <AmountDisplay amount={selectedSale.balance} rates={rates} storedRate={selectedSale.exchange_rate} />
                  </div>

                  {payments.length > 0 && (
                    <>
                      <hr />
                      <p className="text-muted small mb-2">Historial de pagos</p>
                      <div className="table-responsive">
                        <table className="table table-sm table-hover mb-0">
                          <thead className="table-light">
                            <tr>
                              <th className="small">Fecha</th>
                              <th className="small">Monto $</th>
                              <th className="small">Monto Bs</th>
                              <th className="small">Método</th>
                              <th></th>
                            </tr>
                          </thead>
                          <tbody>
                            {payments.map(p => {
                              const bs = p.exchange_rate
                                ? parseFloat(p.amount) * parseFloat(p.exchange_rate)
                                : null;
                              return (
                                <tr key={p.id}>
                                  <td className="small text-muted">
                                    {formatDate(p.payment_date || p.created_at)}
                                  </td>
                                  <td className="small text-success fw-bold">
                                    {formatCurrency(p.amount, 'USD')}
                                  </td>
                                  <td className="small">
                                    {bs !== null
                                      ? <span className="text-success fw-bold">{formatCurrency(bs, 'BsF')}</span>
                                      : <span className="text-warning" title="Sin tasa registrada">—</span>
                                    }
                                  </td>
                                  <td className="small text-muted">
                                    {METHOD_LABELS[p.method] || p.method || '—'}
                                  </td>
                                  <td className="text-end">
                                    <button
                                      type="button"
                                      className="btn btn-xs btn-outline-primary me-1"
                                      title="Editar pago"
                                      onClick={() => handleEditPago(p)}
                                    >
                                      <i className="bi bi-pencil"></i>
                                    </button>
                                    <button
                                      type="button"
                                      className="btn btn-xs btn-outline-danger"
                                      title="Eliminar pago"
                                      onClick={() => handleDeletePago(p)}
                                    >
                                      <i className="bi bi-trash"></i>
                                    </button>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </>
                  )}

                  {(parseFloat(selectedSale.balance) > 0 || showPayForm) && (
                    <>
                      {!showPayForm ? (
                        <button className="btn btn-success w-100 mt-3" onClick={() => {
                          const suggested = Math.min(
                            parseFloat(selectedSale.valor_cuota || 0),
                            parseFloat(selectedSale.balance)
                          );
                          setPayForm(f => ({ ...f, cuotasAPagar: 1, amount: suggested > 0 ? suggested.toFixed(2) : '' }));
                          setShowPayForm(true);
                        }}>
                          <i className="bi bi-cash-coin me-2"></i>Registrar Pago
                        </button>
                      ) : (
                        <form onSubmit={handleSubmitPago} className="mt-3" noValidate>
                          <hr />
                          <p className="fw-bold mb-3">{editingPayment ? 'Editar Pago' : 'Nuevo Pago'}</p>
                          {!editingPayment && parseFloat(selectedSale.valor_cuota || 0) > 0 && (
                            <div className="mb-3">
                              <label className="form-label">Cuotas a pagar</label>
                              <input
                                type="number"
                                className="form-control"
                                min={1}
                                max={selectedSale.cuotas - getCuotasPagadas(selectedSale) || 1}
                                value={payForm.cuotasAPagar}
                                onChange={e => {
                                  const n = Math.max(1, parseInt(e.target.value) || 1);
                                  const suggested = Math.min(
                                    n * parseFloat(selectedSale.valor_cuota),
                                    parseFloat(selectedSale.balance)
                                  );
                                  setPayForm({ ...payForm, cuotasAPagar: n, amount: suggested.toFixed(2) });
                                }}
                              />
                              <small className="text-muted">
                                {formatCurrency(selectedSale.valor_cuota || 0, 'USD')}/cuota · {selectedSale.cuotas - getCuotasPagadas(selectedSale)} restantes
                              </small>
                            </div>
                          )}
                          <div className="mb-3">
                            <label className="form-label">Monto *</label>
                            <input
                              type="text"
                              inputMode="decimal"
                              className="form-control"
                              value={payForm.amount}
                              onChange={e => {
                                const raw = e.target.value.replace(/,/g, '').replace(/[^0-9.]/g, '');
                                setPayForm({ ...payForm, amount: raw });
                              }}
                              onBlur={() => {
                                const num = parseFloat(payForm.amount);
                                if (!isNaN(num) && num > 0) {
                                  const [int, dec = '00'] = num.toFixed(2).split('.');
                                  const formatted = int.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '.' + dec;
                                  setPayForm({ ...payForm, amount: formatted });
                                }
                              }}
                              onFocus={e => {
                                const raw = payForm.amount.replace(/,/g, '');
                                setPayForm({ ...payForm, amount: raw });
                                e.target.select();
                              }}
                              placeholder={`Sugerido: ${formatCurrency(selectedSale.valor_cuota || 0, 'USD')} · Máx: ${formatCurrency(selectedSale.balance, 'USD')}`}
                            />
                          </div>
                          <div className="mb-3">
                            <label className="form-label">Fecha de pago *</label>
                            <input
                              type="date"
                              className="form-control"
                              value={payForm.payment_date}
                              onChange={e => setPayForm({ ...payForm, payment_date: e.target.value })}
                            />
                          </div>
                          <div className="mb-3">
                            <label className="form-label">
                              Tasa BCV <small className="text-muted">(Bs. por $1)</small>
                            </label>
                            <input
                              type="text"
                              inputMode="decimal"
                              className="form-control"
                              value={payForm.exchange_rate}
                              onChange={e => setPayForm({ ...payForm, exchange_rate: e.target.value.replace(/[^0-9.]/g, '') })}
                              placeholder="Ej: 773.31"
                            />
                          </div>
                          <div className="mb-3">
                            <label className="form-label">Método de pago</label>
                            <select
                              className="form-select"
                              value={payForm.method}
                              onChange={e => setPayForm({ ...payForm, method: e.target.value })}
                            >
                              <option value="">Sin especificar</option>
                              <option value="cash">Efectivo</option>
                              <option value="transfer">Pago Móvil</option>
                              <option value="card">Cobro Externo</option>
                            </select>
                          </div>
                          <div className="d-flex gap-2">
                            <button type="submit" className="btn btn-success flex-fill">Guardar Pago</button>
                            <button type="button" className="btn btn-outline-secondary" onClick={() => { setShowPayForm(false); setEditingPayment(null); }}>Cancelar</button>
                          </div>
                        </form>
                      )}
                    </>
                  )}

                </div>
              </div>
            ) : (
              <div className="text-center text-muted mt-5">
                <i className="bi bi-credit-card fs-1 d-block mb-3"></i>
                <p>Selecciona una venta para ver el detalle y registrar pagos</p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ══════════════ PESTAÑA PAGOS ══════════════ */}
      {viewMode === 'log' && (
        <div className="payments-log-printable">

          {/* Encabezado visible solo al imprimir */}
          <div className="print-only payments-log-print-header mb-3">
            <div>
              <h4>Registro de Pagos</h4>
              <p className="mb-0 text-muted">
                {logFilter === 'day' ? formatDayHeader(selectedDay) : logMonthLabel}
              </p>
            </div>
            <div className="text-end">
              <small className="text-muted">
                Generado el {new Date().toLocaleDateString('es-ES', { day: '2-digit', month: 'long', year: 'numeric' })}
              </small>
              {paymentLogFiltered.length > 0 && (
                <p className="mb-0 fw-bold">
                  {paymentLogFiltered.length} {paymentLogFiltered.length === 1 ? 'pago' : 'pagos'} · {formatCurrency(logTotal, 'USD')}
                </p>
              )}
            </div>
          </div>

        <div className="row">
          <div className="col-12">
            <div className="card">
              <div className="card-header dashboard-card-header d-flex justify-content-between align-items-center flex-wrap gap-2">
                <div className="d-flex align-items-center gap-3">
                  <strong>Registro de Pagos</strong>
                  {!loadingLog && paymentLogFiltered.length > 0 && (
                    <span className="badge bg-secondary">{paymentLogFiltered.length} pagos · {formatCurrency(logTotal, 'USD')}</span>
                  )}
                </div>
                <div className="d-flex align-items-center gap-2">
                  {!loadingLog && paymentLogFiltered.length > 0 && (
                    <button
                      type="button"
                      className="btn btn-sm btn-outline-secondary"
                      onClick={handlePrintLog}
                      title="Exportar PDF"
                    >
                      <i className="bi bi-file-pdf me-1"></i>PDF
                    </button>
                  )}
                  <div className="btn-group btn-group-sm">
                    <button
                      type="button"
                      className={`btn ${logFilter === 'day' ? 'btn-primary' : 'btn-outline-primary'}`}
                      onClick={() => setLogFilter('day')}
                    >
                      <i className="bi bi-calendar-day me-1"></i>Día
                    </button>
                    <button
                      type="button"
                      className={`btn ${logFilter === 'month' ? 'btn-primary' : 'btn-outline-primary'}`}
                      onClick={() => setLogFilter('month')}
                    >
                      <i className="bi bi-calendar-month me-1"></i>Mes
                    </button>
                  </div>
                </div>
              </div>

              {/* Filtro de fecha + búsqueda */}
              <div className="card-body border-bottom py-3 px-3">
                <div className="d-flex align-items-center gap-2">
                  <div className="d-flex align-items-center gap-2 flex-shrink-0">
                    <button
                      className="btn btn-sm btn-outline-secondary"
                      onClick={() => {
                        if (logFilter === 'day') {
                          const d = new Date(selectedDay + 'T00:00:00');
                          d.setDate(d.getDate() - 1);
                          setSelectedDay(d.toISOString().split('T')[0]);
                        } else {
                          const [y, m] = logMonth.split('-').map(Number);
                          const prev = new Date(y, m - 2, 1);
                          setLogMonth(`${prev.getFullYear()}-${String(prev.getMonth() + 1).padStart(2, '0')}`);
                        }
                      }}
                    >
                      <i className="bi bi-chevron-left"></i>
                    </button>
                    {logFilter === 'day' ? (
                      <>
                        <input
                          type="date"
                          className="form-control form-control-sm log-filter-date-input"
                          value={selectedDay}
                          max={new Date().toISOString().split('T')[0]}
                          onChange={e => setSelectedDay(e.target.value)}
                        />
                        <button
                          className="btn btn-sm btn-outline-secondary"
                          disabled={selectedDay >= new Date().toISOString().split('T')[0]}
                          onClick={() => {
                            const d = new Date(selectedDay + 'T00:00:00');
                            d.setDate(d.getDate() + 1);
                            setSelectedDay(d.toISOString().split('T')[0]);
                          }}
                        >
                          <i className="bi bi-chevron-right"></i>
                        </button>
                        <small className="text-muted ms-1">{formatDayHeader(selectedDay)}</small>
                      </>
                    ) : (
                      <>
                        <input
                          type="month"
                          className="form-control form-control-sm period-month-input"
                          value={logMonth}
                          max={new Date().toISOString().slice(0, 7)}
                          onChange={e => setLogMonth(e.target.value)}
                        />
                        <button
                          className="btn btn-sm btn-outline-secondary"
                          disabled={logMonth >= new Date().toISOString().slice(0, 7)}
                          onClick={() => {
                            const [y, m] = logMonth.split('-').map(Number);
                            const next = new Date(y, m, 1);
                            setLogMonth(`${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}`);
                          }}
                        >
                          <i className="bi bi-chevron-right"></i>
                        </button>
                      </>
                    )}
                  </div>
                  <div className="input-group input-group-sm ms-auto log-search-input">
                    <span className="input-group-text bg-white border-end-0">
                      <i className="bi bi-search text-muted"></i>
                    </span>
                    <input
                      type="text"
                      className="form-control border-start-0"
                      placeholder="Filtrar por cliente..."
                      value={logSearch}
                      onChange={e => setLogSearch(e.target.value)}
                    />
                    {logSearch && (
                      <button className="btn btn-outline-secondary" type="button" onClick={() => setLogSearch('')}>
                        <i className="bi bi-x"></i>
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Tabla de pagos */}
              <div className="card-body p-0">
                {loadingLog ? (
                  <div className="p-3 d-flex flex-column gap-2">
                    {Array.from({ length: 5 }).map((_, i) => (
                      <div key={i} className="skeleton-card" style={{ '--bar-width': '100%', height: '36px' }}></div>
                    ))}
                  </div>
                ) : paymentLog.length === 0 ? (
                  <p className="text-muted text-center py-5">
                    <i className="bi bi-inbox fs-3 d-block mb-2"></i>
                    No hay pagos registrados para este período
                  </p>
                ) : paymentLogFiltered.length === 0 ? (
                  <p className="text-muted text-center py-5">
                    <i className="bi bi-search fs-3 d-block mb-2"></i>
                    Sin resultados para &ldquo;{logSearch}&rdquo;
                  </p>
                ) : (
                  <div className="table-responsive">
                    <table className="table table-sm table-hover mb-0">
                      <thead className="table-light">
                        <tr>
                          {logFilter === 'day' && <th className="small ps-3">Fecha</th>}
                          <th className="small ps-3">Cliente</th>
                          <th className="small">Monto $</th>
                          <th className="small">Monto Bs</th>
                          <th className="small">Método</th>
                          <th></th>
                        </tr>
                      </thead>
                      <tbody>
                        {logFilter === 'day'
                          ? paymentLogFiltered.map(p => {
                              const bs = p.exchange_rate ? parseFloat(p.amount) * parseFloat(p.exchange_rate) : null;
                              return (
                                <tr key={p.id}>
                                  <td className="small text-muted ps-3">{formatDate(p.payment_date)}</td>
                                  <td className="small ps-3 fw-semibold">{p.customer_name}</td>
                                  <td className="small text-success fw-bold">{formatCurrency(p.amount, 'USD')}</td>
                                  <td className="small">
                                    {bs !== null
                                      ? <span className="text-success fw-bold">{formatCurrency(bs, 'BsF')}</span>
                                      : <span className="text-warning" title="Sin tasa registrada">—</span>
                                    }
                                  </td>
                                  <td className="small text-muted">{METHOD_LABELS[p.method] || p.method || '—'}</td>
                                  <td className="text-end pe-3">
                                    <button
                                      type="button"
                                      className="btn btn-xs btn-outline-primary me-1"
                                      title="Ver venta"
                                      onClick={() => handleViewSaleFromLog(p)}
                                    >
                                      <i className="bi bi-eye"></i>
                                    </button>
                                    <button
                                      type="button"
                                      className="btn btn-xs btn-outline-danger"
                                      title="Eliminar pago"
                                      onClick={() => handleDeleteFromLog(p)}
                                    >
                                      <i className="bi bi-trash"></i>
                                    </button>
                                  </td>
                                </tr>
                              );
                            })
                          : paymentLogGrouped.flatMap(([day, group]) => {
                              const dayTotal = group.reduce((s, p) => s + parseFloat(p.amount), 0);
                              return [
                                <tr key={`header-${day}`} className="payments-log-day-header">
                                  <td colSpan={5} className="ps-3">
                                    <i className="bi bi-calendar3 me-2"></i>
                                    {formatDayHeader(day)}
                                    <span className="ms-3 text-muted fw-normal">
                                      {group.length} {group.length === 1 ? 'pago' : 'pagos'} · {formatCurrency(dayTotal, 'USD')}
                                    </span>
                                  </td>
                                </tr>,
                                ...group.map(p => {
                                  const bs = p.exchange_rate ? parseFloat(p.amount) * parseFloat(p.exchange_rate) : null;
                                  return (
                                    <tr key={p.id}>
                                      <td className="small ps-3 fw-semibold">{p.customer_name}</td>
                                      <td className="small text-success fw-bold">{formatCurrency(p.amount, 'USD')}</td>
                                      <td className="small">
                                        {bs !== null
                                          ? <span className="text-success fw-bold">{formatCurrency(bs, 'BsF')}</span>
                                          : <span className="text-warning" title="Sin tasa registrada">—</span>
                                        }
                                      </td>
                                      <td className="small text-muted">{METHOD_LABELS[p.method] || p.method || '—'}</td>
                                      <td className="text-end pe-3">
                                        <button
                                          type="button"
                                          className="btn btn-xs btn-outline-primary me-1"
                                          title="Ver venta"
                                          onClick={() => handleViewSaleFromLog(p)}
                                        >
                                          <i className="bi bi-eye"></i>
                                        </button>
                                        <button
                                          type="button"
                                          className="btn btn-xs btn-outline-danger"
                                          title="Eliminar pago"
                                          onClick={() => handleDeleteFromLog(p)}
                                        >
                                          <i className="bi bi-trash"></i>
                                        </button>
                                      </td>
                                    </tr>
                                  );
                                })
                              ];
                            })
                        }
                      </tbody>
                      {paymentLog.length > 0 && (
                        <tfoot className="table-light">
                          <tr>
                            <td colSpan={logFilter === 'day' ? 2 : 1} className="small fw-bold ps-3 text-end">
                              Total del período:
                            </td>
                            <td className="small text-success fw-bold">{formatCurrency(logTotal, 'USD')}</td>
                            <td colSpan={3}></td>
                          </tr>
                        </tfoot>
                      )}
                    </table>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
        </div>
      )}
    </>
  );
};

export default Payments;
