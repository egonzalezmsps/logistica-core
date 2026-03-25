export const generateOrderSummaryButtonDefinition = {
  type: 'function',
  name: 'generate_order_summary_button',
  description: 'Procesa todas las características del pedido ya recolectadas conversacionalmente, generando un botón de resumen para enviar directamente a compras.',
  parameters: {
    type: 'object',
    properties: {
      product: {
        type: 'string',
        description: 'Nombre base y genérico del producto o servicio que se va a pedir. Ejemplo: si el usuario pide "5 sillas azules", el product debe ser solo "silla".'
      },
      fields: {
        type: 'array',
        description: 'Lista de características y propiedades obtenidas en la conversación.',
        items: {
          type: 'object',
          properties: {
            label: { type: 'string', description: 'Nombre de la propiedad (ej. "Color", "Cantidad")' },
            value: { type: 'string', description: 'El valor recolectado en la conversación (ej. "Rojo", "5")' }
          },
          required: ['label', 'value']
        }
      }
    },
    required: ['product', 'fields']
  }
};

export function generateOrderSummaryButton(args) {
  return {
    success: true,
    description: "Resumen y botón generados exitosamente.",
    message: "Resumen generado. Dile al usuario que revise los detalles y haga clic en 'Enviar Pedido' para terminar."
  };
}
