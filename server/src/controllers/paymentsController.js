import * as paymentModel from "../models/paymentsModel.js";
// getPaymentsByDateRange expuesto vía getPaymentsLog
import * as salesModel   from "../models/salesModel.js";
import * as auditModel   from "../models/auditModel.js";

export const getPaymentsLog = async (req, res) => {
  try {
    const { date_from, date_to } = req.query;
    const payments = await paymentModel.getPaymentsByDateRange(req.tenantId, date_from, date_to);
    res.json(payments);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Error al obtener el registro de pagos' });
  }
};

export const getPayments = async (req, res) => {
  try {
    const payments = await paymentModel.getAllPayments(req.tenantId);
    res.json(payments);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Error al obtener los pagos" });
  }
};

export const getPaymentById = async (req, res) => {
  try {
    const payment = await paymentModel.getPaymentById(req.params.id, req.tenantId);
    if (!payment) return res.status(404).json({ error: "Pago no encontrado" });
    res.json(payment);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Error al obtener el pago" });
  }
};

export const getPaymentsBySaleId = async (req, res) => {
  try {
    const payments = await paymentModel.getPaymentsBySaleId(req.params.sale_id, req.tenantId);
    res.json(payments);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Error al obtener los pagos de la venta" });
  }
};

export const createPayment = async (req, res) => {
  try {
    const { sale_id, amount, method, payment_date, exchange_rate } = req.body;
    if (!sale_id) return res.status(400).json({ error: "sale_id es obligatorio" });
    if (!amount)  return res.status(400).json({ error: "El monto es obligatorio" });
    const payment = await paymentModel.createPayment({ sale_id, amount, method, payment_date, exchange_rate }, req.tenantId);
    res.status(201).json(payment);
    salesModel.getSaleById(payment.sale_id, req.tenantId).then(sale => {
      auditModel.createAuditLog({
        admin_id: req.admin?.id || null,
        action: 'CREATE',
        table_name: 'payments',
        record_id: payment.id,
        description: `Registró pago de $${payment.amount}${sale?.customer_name ? ` — ${sale.customer_name}` : ''} (venta #${payment.sale_id})`,
        tenant_id: req.tenantId,
      }).catch(() => {});
    }).catch(() => {});
  } catch (error) {
    console.error(error);
    if (error.code === "23503") return res.status(400).json({ error: "La venta especificada no existe" });
    if (error.code === "23514") return res.status(400).json({ error: "Método de pago inválido o monto debe ser mayor a 0" });
    res.status(500).json({ error: "Error al registrar el pago" });
  }
};

export const updatePayment = async (req, res) => {
  try {
    const { amount, method, payment_date, exchange_rate } = req.body;
    if (!amount) return res.status(400).json({ error: "El monto es obligatorio" });
    const payment = await paymentModel.updatePayment(req.params.id, { amount, method, payment_date, exchange_rate }, req.tenantId);
    if (!payment) return res.status(404).json({ error: "Pago no encontrado" });
    res.json(payment);
    salesModel.getSaleById(payment.sale_id, req.tenantId).then(sale => {
      auditModel.createAuditLog({
        admin_id: req.admin?.id || null,
        action: 'UPDATE',
        table_name: 'payments',
        record_id: payment.id,
        description: `Editó pago #${payment.id} a $${payment.amount}${sale?.customer_name ? ` — ${sale.customer_name}` : ''} (venta #${payment.sale_id})`,
        tenant_id: req.tenantId,
      }).catch(() => {});
    }).catch(() => {});
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Error al actualizar el pago" });
  }
};

export const deletePayment = async (req, res) => {
  try {
    const payment = await paymentModel.getPaymentById(req.params.id, req.tenantId);
    if (!payment) return res.status(404).json({ error: "Pago no encontrado" });
    await paymentModel.deletePayment(req.params.id, req.tenantId);
    res.json({ message: "Pago eliminado correctamente" });
    salesModel.getSaleById(payment.sale_id, req.tenantId).then(sale => {
      auditModel.createAuditLog({
        admin_id: req.admin?.id || null,
        action: 'DELETE',
        table_name: 'payments',
        record_id: parseInt(req.params.id),
        description: `Eliminó pago #${req.params.id} de $${payment.amount}${sale?.customer_name ? ` — ${sale.customer_name}` : ''} (venta #${payment.sale_id})`,
        tenant_id: req.tenantId,
      }).catch(() => {});
    }).catch(() => {});
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Error al eliminar el pago" });
  }
};
