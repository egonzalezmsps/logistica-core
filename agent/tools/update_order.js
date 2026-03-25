import { getOrder, updateOrderDetails } from '../../utils/order_storage.js';
import { getEstimatedPrice } from '../price-estimator.js';

export const updateOrderDefinition = {
  type: 'function',
  name: 'update_order',
  description: 'Actualiza los detalles de una solicitud/pedido existente. Se usa cuando el usuario solicita hacer cambios en su pedido escribiendo "Ok actualiza la solicitud".',
  parameters: {
    type: 'object',
    properties: {
      orderId: {
        type: 'string',
        description: 'El ID de la orden que se va a actualizar (inyectado desde el contexto).'
      },
      fields: {
        type: 'array',
        description: 'Lista de características modificadas y conservadas. Debes incluir TODOS los campos acordados hasta este punto.',
        items: {
          type: 'object',
          properties: {
            label: { type: 'string', description: 'Nombre de la propiedad (ej. "Color", "Cantidad")' },
            value: { type: 'string', description: 'El nuevo valor acordado (ej. "Rojo", "10")' }
          },
          required: ['label', 'value']
        }
      }
    },
    required: ['orderId', 'fields']
  }
};

export async function updateOrder(client, args) {
  const { orderId, fields } = args;

  if (!orderId) {
    return { success: false, message: 'No se recibió un Order ID válido.' };
  }

  const order = getOrder(orderId);
  
  if (!order) {
    return { success: false, message: `No se encontró la orden con ID ${orderId}.` };
  }

  if (!order.channelId || !order.messageTs) {
    return { success: false, message: `La orden ${orderId} no tiene un mensaje asociado en ningún canal para actualizar.` };
  }

  // 1. Unificar y conservar campos preexistentes que no se modifican
  const existingFields = order.fields || [];
  const mergedFieldsMap = new Map();
  
  existingFields.forEach(f => mergedFieldsMap.set(f.label.toLowerCase(), f));
  
  fields.forEach(f => {
    mergedFieldsMap.set(f.label.toLowerCase(), { label: f.label, value: f.value });
  });

  const finalFields = Array.from(mergedFieldsMap.values());

  // 2. Recalcular el estimado
  const materialsForPrice = finalFields.map(f => ({ name: f.label, quantity: f.value, unit: '' }));
  const estimatedPrice = await getEstimatedPrice(order.product, materialsForPrice);

  // 3. Preparar los bloques, modificando la estructura existente para no perder estado de aprobación
  let existingBlocks = [];
  let existingAttachments = [];
  let metadataToPreserve = {};
  
  try {
    const historyResp = await client.conversations.history({
      channel: order.channelId,
      latest: order.messageTs,
      inclusive: true,
      limit: 1,
      include_all_metadata: true
    });
    
    if (historyResp.messages && historyResp.messages.length > 0) {
      const msg = historyResp.messages[0];
      metadataToPreserve = msg.metadata || {};
      existingBlocks = msg.blocks || [];
      existingAttachments = msg.attachments || [];
    }
  } catch(e) {
    console.warn("Could not fetch history to preserve message state: ", e);
  }

  const tableRows = [
    [
      { type: 'rich_text', elements: [{ type: 'rich_text_section', elements: [{ type: 'text', text: 'Material/Atributo', style: { bold: true } }] }] },
      { type: 'rich_text', elements: [{ type: 'rich_text_section', elements: [{ type: 'text', text: 'Cantidad/Valor', style: { bold: true } }] }] }
    ]
  ];

  finalFields.forEach(f => {
    tableRows.push([
      { type: 'rich_text', elements: [{ type: 'rich_text_section', elements: [{ type: 'text', text: f.label }] }] },
      { type: 'rich_text', elements: [{ type: 'rich_text_section', elements: [{ type: 'text', text: String(f.value) }] }] }
    ]);
  });
  
  const newTableBlock = { type: 'table', rows: tableRows };
  const newPriceText = `*Precio total aproximado:* ${estimatedPrice}`;
  const lastUpdateText = `_Última actualización: ${new Date().toLocaleString('es-MX', { timeZone: 'America/Mexico_City' })}_`;

  function updateBlocksList(blocksArray) {
    if (!blocksArray || blocksArray.length === 0) return false;
    let updated = false;
    
    let tableIndex = blocksArray.findIndex(b => b.type === 'table');
    if (tableIndex !== -1) {
      blocksArray[tableIndex] = newTableBlock;
      updated = true;
    }
    
    let priceIndex = blocksArray.findIndex(b => b.type === 'section' && b.text && b.text.text && b.text.text.includes('*Precio total aproximado:*'));
    if (priceIndex !== -1) {
      blocksArray[priceIndex].text.text = newPriceText;
      updated = true;
    }

    if (updated) {
      let contextIndex = blocksArray.findIndex(b => b.type === 'context' && b.elements && b.elements[0].text && b.elements[0].text.includes('Última actualización:'));
      let contextBlock = {
        type: 'context',
        elements: [ { type: 'mrkdwn', text: lastUpdateText } ]
      };
      
      if (contextIndex !== -1) {
        blocksArray[contextIndex] = contextBlock;
      } else {
        let actionsIndex = blocksArray.findIndex(b => b.type === 'actions');
        let insertPos = actionsIndex !== -1 ? actionsIndex : blocksArray.length;
        blocksArray.splice(insertPos, 0, contextBlock);
      }
    }
    return updated;
  }

  let updatedMain = updateBlocksList(existingBlocks);
  let updatedAttachment = false;

  if (existingAttachments && existingAttachments.length > 0) {
    // Modify attachments blocks in place
    for (let att of existingAttachments) {
       if (updateBlocksList(att.blocks)) {
         updatedAttachment = true;
       }
    }
  }

  // Fallback si por alguna razón no se encontró la tabla en el mensaje (ej. mensaje corrupto o antiguo)
  if (!updatedMain && !updatedAttachment) {
    existingBlocks = [
      {
        type: 'header',
        text: { type: 'plain_text', text: `Solicitud Pendiente ${orderId}: ${order.product} (Actualizada)`, emoji: true },
      },
      {
        type: 'section',
        text: { type: 'mrkdwn', text: `*Solicitado por:* <@${order.userId}>\n\n*Resumen de la solicitud actualizada:*` }
      },
      newTableBlock,
      {
        type: 'section',
        text: { type: 'mrkdwn', text: newPriceText }
      },
      {
        type: 'context',
        elements: [ { type: 'mrkdwn', text: lastUpdateText } ]
      },
      {
        type: 'actions',
        elements: [
          { type: 'button', text: { type: 'plain_text', text: 'Aceptar', emoji: true }, style: 'primary', action_id: 'accept_order', value: orderId },
          { type: 'button', text: { type: 'plain_text', text: 'Rechazar', emoji: true }, style: 'danger', action_id: 'reject_order', value: orderId },
          { type: 'button', text: { type: 'plain_text', text: 'Iniciar Conversación', emoji: true }, action_id: 'start_conversation', value: orderId }
        ]
      }
    ];
    existingAttachments = []; // Limpiamos attachments para evitar duplicados
  }

  try {
    // 4. Actualizar el mensaje de slack usando `update`
    await client.chat.update({
      channel: order.channelId,
      ts: order.messageTs,
      text: '',
      blocks: existingBlocks.length > 0 ? existingBlocks : undefined,
      attachments: existingAttachments,
      ...(metadataToPreserve.event_type ? { metadata: metadataToPreserve } : {})
    });

    // 5. Actualizar estado local (modificar el orders.json)
    updateOrderDetails(orderId, { fields: finalFields });

    return { 
      success: true, 
      message: `Solicitud ${orderId} actualizada exitosamente en el canal principal.` 
    };

  } catch (error) {
    console.error('Error updating message:', error.message);
    return { success: false, message: `Ocurrió un error al actualizar: ${error.message}` };
  }
}