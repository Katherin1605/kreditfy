import pool from "../../db/config.js";

pool.query(`
  CREATE TABLE IF NOT EXISTS monthly_closings (
    id         SERIAL PRIMARY KEY,
    year       INTEGER     NOT NULL,
    month      INTEGER     NOT NULL,
    notas      TEXT,
    cerrado    BOOLEAN     NOT NULL DEFAULT FALSE,
    tenant_id  INTEGER     REFERENCES tenants(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT monthly_closings_year_month_tenant_key UNIQUE (year, month, tenant_id)
  )
`).catch(err => console.error('[earnings] Error en migración monthly_closings:', err));

export const getMonthlySummary = async (year, currency = '', tenantId) => {
  const targetYear = parseInt(year) || new Date().getFullYear();
  const params = [targetYear];
  let idx = 2;

  let tenantFilter = '';
  if (tenantId != null) {
    tenantFilter = `AND tenant_id = $${idx++}`;
    params.push(tenantId);
  }
  const cFilter = currency ? ` AND currency = $${idx++}` : '';
  if (currency) params.push(currency);

  const [ingresosRes, gastosRes, closingsRes, ventasRes] = await Promise.all([
    pool.query(
      `SELECT EXTRACT(MONTH FROM payment_date)::int                                        AS month,
              SUM(amount)::numeric                                                           AS ingresos,
              SUM(CASE WHEN exchange_rate IS NOT NULL THEN amount * exchange_rate ELSE 0 END)::numeric AS ingresos_bs,
              SUM(CASE WHEN exchange_rate IS NULL     THEN amount                ELSE 0 END)::numeric AS ingresos_sin_tasa
       FROM payments
       WHERE EXTRACT(YEAR FROM payment_date) = $1 ${tenantFilter}${cFilter}
       GROUP BY EXTRACT(MONTH FROM payment_date)`,
      params
    ),
    pool.query(
      `SELECT EXTRACT(MONTH FROM date)::int                                                          AS month,
              SUM(cost * quantity)::numeric                                                           AS gastos,
              SUM(CASE WHEN exchange_rate IS NOT NULL THEN cost * quantity * exchange_rate ELSE 0 END)::numeric AS gastos_bs,
              SUM(CASE WHEN exchange_rate IS NULL     THEN cost * quantity                ELSE 0 END)::numeric AS gastos_sin_tasa
       FROM shopping
       WHERE EXTRACT(YEAR FROM date) = $1 ${tenantFilter}${cFilter}
       GROUP BY EXTRACT(MONTH FROM date)`,
      params
    ),
    pool.query(
      `SELECT * FROM monthly_closings WHERE year = $1 ${tenantId != null ? `AND tenant_id = $2` : ''}`,
      tenantId != null ? [targetYear, tenantId] : [targetYear]
    ),
    pool.query(
      `SELECT EXTRACT(MONTH FROM sale_date)::int AS month,
              SUM(total)::numeric                 AS ventas
       FROM sales
       WHERE EXTRACT(YEAR FROM sale_date) = $1 ${tenantFilter}
       GROUP BY EXTRACT(MONTH FROM sale_date)`,
      tenantId != null ? [targetYear, tenantId] : [targetYear]
    ),
  ]);

  const MONTH_NAMES = [
    '', 'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
    'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre',
  ];

  const months = [];
  for (let m = 1; m <= 12; m++) {
    const ingRow   = ingresosRes.rows.find(r => r.month === m);
    const gasRow   = gastosRes.rows.find(r => r.month === m);
    const closing  = closingsRes.rows.find(r => r.month === m);
    const ventaRow = ventasRes.rows.find(r => r.month === m);

    const ventas             = parseFloat(ventaRow?.ventas           || 0);
    const ingresos           = parseFloat(ingRow?.ingresos           || 0);
    const ingresos_bs        = parseFloat(ingRow?.ingresos_bs        || 0);
    const ingresos_sin_tasa  = parseFloat(ingRow?.ingresos_sin_tasa  || 0);
    const gastos             = parseFloat(gasRow?.gastos             || 0);
    const gastos_bs          = parseFloat(gasRow?.gastos_bs          || 0);
    const gastos_sin_tasa    = parseFloat(gasRow?.gastos_sin_tasa    || 0);
    const ganancia           = ingresos - gastos;
    const ganancia_bs        = ingresos_bs - gastos_bs;

    months.push({
      month:      m,
      month_name: MONTH_NAMES[m],
      year:       targetYear,
      ventas,
      ingresos,
      ingresos_bs,
      ingresos_sin_tasa,
      gastos,
      gastos_bs,
      gastos_sin_tasa,
      ganancia,
      ganancia_bs,
      socio_1:    ganancia / 2,
      socio_2:    ganancia / 2,
      socio_1_bs: ganancia_bs / 2,
      socio_2_bs: ganancia_bs / 2,
      cerrado:   closing?.cerrado || false,
      notas:     closing?.notas   || null,
    });
  }

  return months;
};

export const upsertClosing = async (year, month, { notas, cerrado }, tenantId) => {
  const result = await pool.query(
    `INSERT INTO monthly_closings (year, month, notas, cerrado, tenant_id)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (year, month, tenant_id) DO UPDATE
       SET notas = EXCLUDED.notas, cerrado = EXCLUDED.cerrado
     RETURNING *`,
    [year, month, notas ?? null, cerrado ?? false, tenantId]
  );
  return result.rows[0];
};

export const getAvailableYears = async (tenantId) => {
  const params = [];
  const filter = tenantId != null ? (params.push(tenantId), `WHERE tenant_id = $1`) : '';
  const result = await pool.query(
    `SELECT DISTINCT year FROM (
       SELECT EXTRACT(YEAR FROM payment_date)::int AS year FROM payments         ${filter}
       UNION
       SELECT EXTRACT(YEAR FROM sale_date)::int    AS year FROM sales            ${filter}
       UNION
       SELECT EXTRACT(YEAR FROM date)::int         AS year FROM shopping         ${filter}
       UNION
       SELECT year                                          FROM monthly_closings ${filter}
     ) y
     WHERE year IS NOT NULL
     ORDER BY year DESC`,
    params
  );
  return result.rows.map(r => r.year);
};
