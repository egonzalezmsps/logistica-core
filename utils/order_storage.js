import fs from 'fs';
import path from 'path';

const ORDERS_FILE = path.join(process.cwd(), 'orders.json');

// Initialize the file if it doesn't exist
if (!fs.existsSync(ORDERS_FILE)) {
  fs.writeFileSync(ORDERS_FILE, JSON.stringify([]));
}

function readOrders() {
  try {
    const data = fs.readFileSync(ORDERS_FILE, 'utf8');
    if (!data || data.trim() === '') {
      return [];
    }
    return JSON.parse(data);
  } catch (error) {
    console.error('Error reading orders.json:', error);
    return [];
  }
}

function writeOrders(orders) {
  try {
    fs.writeFileSync(ORDERS_FILE, JSON.stringify(orders, null, 2));
  } catch (error) {
    console.error('Error writing to orders.json:', error);
  }
}

export function getStatus(type, extraData = {}) {
  switch (type) {
    case 'pending':
      return "Esperando revisión";
    case 'submitted':
      return "Esperando aprobación";
    case 'approved':
      return "Aprobada, falta llenar formulario";
    case 'rejected':
      return "No aprobada";
    case 'final_approved':
      if (extraData.date) {
        return `Compra en curso. Se estima que este para ${extraData.date}`;
      }
      return "Compra en curso";
    case 'final_rejected':
      return "Pedido rechazado";
    default:
      return type;
  }
}

export function createOrder(userId, product) {
  const orders = readOrders();
  let orderId;
  do {
    // Generate a random 4-digit ID
    orderId = Math.floor(1000 + Math.random() * 9000).toString();
  } while (orders.some(o => o.id === orderId));

  const newOrder = {
    id: orderId,
    userId,
    product,
    status: getStatus('pending'),
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  orders.push(newOrder);
  writeOrders(orders);
  return newOrder;
}

export function updateOrderStatus(orderId, status) {
  const orders = readOrders();
  const orderIndex = orders.findIndex(o => o.id === orderId);
  if (orderIndex !== -1) {
    orders[orderIndex].status = status;
    orders[orderIndex].updatedAt = new Date().toISOString();
    writeOrders(orders);
    return orders[orderIndex];
  }
  return null;
}

export function updateOrderDetails(orderId, updates) {
  const orders = readOrders();
  const orderIndex = orders.findIndex(o => o.id === String(orderId));
  if (orderIndex !== -1) {
    orders[orderIndex] = { ...orders[orderIndex], ...updates, updatedAt: new Date().toISOString() };
    writeOrders(orders);
    return orders[orderIndex];
  }
  return null;
}

export function getOrder(orderId) {
  const orders = readOrders();
  return orders.find(o => o.id === String(orderId));
}

export function getUserOrders(userId) {
  const orders = readOrders();
  return orders.filter(o => o.userId === userId);
}
