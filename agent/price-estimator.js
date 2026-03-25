import { OpenAI } from 'openai';

const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
});

/**
 * Get estimated price from OpenAI based on product and materials
 * @param {string} product - Product name (e.g., "Plumas")
 * @param {Array} materials - Array of materials with name and quantity
 * @returns {Promise<string>} Estimated price in MXN (e.g., "$250 MXN")
 */
export async function getEstimatedPrice(product, materials) {
  try {
    const materialsText = materials
      .map(m => `- ${m.name}: ${m.quantity}`)
      .join('\n');

    const prompt = `Eres un experto cotizador. Con base en la siguiente solicitud de producto en México, da un precio estimado aproximado en pesos mexicanos (MXN). 
    
Producto: ${product}
Detalles/Cantidades:
${materialsText}

Responde ÚNICAMENTE con el precio en este formato idealmente: "$XXX MXN" o "$XXX-$YYY MXN" si es un rango. Trata de ser muy realista para los precios en México.`;

    const response = await openai.chat.completions.create({
      model: 'gpt-4o-mini',
      messages: [
        {
          role: 'user',
          content: prompt,
        },
      ],
      max_tokens: 100,
      temperature: 0.3,
    });

    return response.choices[0].message.content.trim();
  } catch (error) {
    console.error('Error getting estimated price:', error);
    return 'Precio no disponible';
  }
}
