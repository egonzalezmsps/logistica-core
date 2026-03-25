import { getUserOrders } from '../../utils/order_storage.js';

export const checkOrdersDefinition = {
  type: 'function',
  name: 'check_orders',
  description: 'Consulta el estatus de todos los pedidos o solicitudes activas y pasadas del usuario actual. Úsalo cuando el usuario pregunte "¿Cómo van mis pedidos?", "¿Cuál es el estatus de mi solicitud?" o similares.',
  parameters: {
    type: 'object',
    properties: {
      userId: {
        type: 'string',
        description: 'El ID del usuario de Slack (se inyectará automáticamente desde el contexto).'
      }
    },
    required: []
  }
};

export function checkOrders(userId) {
  const orders = getUserOrders(userId);
  if (!orders || orders.length === 0) {
    return {
      success: true,
      message: "No tienes ningún pedido registrado."
    };
  }
  return {
    success: true,
    orders: orders.map(o => ({
      id: o.id,
      product: o.product,
      status: o.status,
      updatedAt: o.updatedAt
    }))
  };
}
